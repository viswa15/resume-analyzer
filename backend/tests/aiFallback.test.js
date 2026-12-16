// backend/tests/aiFallback.test.js
const { generateWithRetry, streamWithFallback } = require('../utils/geminiClient');
const { createGroqModel } = require('../utils/groqModel');

// Distinct model names per test: the client keeps per-model rate limiters and quota cooldowns.
let n = 0;
const uniqueName = (label) => `${label}-${(n += 1)}`;

const geminiLike = (text) => ({
  generateContent: jest.fn().mockResolvedValue({
    response: { promptFeedback: undefined, candidates: [{ finishReason: 'STOP' }], text: () => text },
  }),
});

const fakeResponse = ({ status = 200, json, headers = {}, chunks = [] }) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: 'status',
  headers: { get: (key) => headers[key.toLowerCase()] ?? null },
  json: async () => json,
  body: (async function* body() {
    for (const chunk of chunks) yield new TextEncoder().encode(chunk);
  })(),
});

describe('spilling over to a model with free capacity', () => {
  it('sends a request to the next model instead of waiting when the first is at its limit', async () => {
    const first = { name: uniqueName('busy'), rpm: 1, model: geminiLike('from first') };
    const second = { name: uniqueName('idle'), rpm: 1, model: geminiLike('from second') };
    const chain = [first, second];

    const started = Date.now();
    const results = await Promise.all([generateWithRetry(chain, 'p'), generateWithRetry(chain, 'p')]);

    expect(results.sort()).toEqual(['from first', 'from second']);
    expect(Date.now() - started).toBeLessThan(2000); // nobody queued for the 60s window
    expect(first.model.generateContent).toHaveBeenCalledTimes(1);
    expect(second.model.generateContent).toHaveBeenCalledTimes(1);
  });

  it('streams from the next model when the first is at its limit', async () => {
    const stream = (text) => jest.fn().mockResolvedValue({ stream: (async function* s() { yield { text: () => text }; })() });
    const first = { name: uniqueName('busy-stream'), rpm: 1, model: { generateContentStream: stream('a') } };
    const second = { name: uniqueName('idle-stream'), rpm: 1, model: { generateContentStream: stream('b') } };

    await streamWithFallback([first, second], 'p', () => {});
    const text = await streamWithFallback([first, second], 'p', () => {});

    expect(text).toBe('b');
    expect(first.model.generateContentStream).toHaveBeenCalledTimes(1);
  });
});

describe('Groq adapter', () => {
  it('returns the reply text in the Gemini response shape and requests JSON mode', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(fakeResponse({
      json: { choices: [{ message: { content: '{"ok":true}' }, finish_reason: 'stop' }] },
    }));
    const model = createGroqModel(
      { apiKey: 'k', model: 'some-model', generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 100 } },
      fetchImpl,
    );

    const { response } = await model.generateContent('Reply in JSON');

    expect(response.text()).toBe('{"ok":true}');
    expect(response.candidates[0].finishReason).toBe('STOP');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toMatchObject({ model: 'some-model', max_completion_tokens: 100, response_format: { type: 'json_object' } });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer k');
  });

  it('reports a truncated reply as MAX_TOKENS', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(fakeResponse({
      json: { choices: [{ message: { content: 'cut' }, finish_reason: 'length' }] },
    }));
    const { response } = await createGroqModel({ apiKey: 'k', model: 'm' }, fetchImpl).generateContent('p');
    expect(response.candidates[0].finishReason).toBe('MAX_TOKENS');
  });

  it('parses streamed server-sent events, including events split across chunks', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(fakeResponse({
      chunks: [
        'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\ndata: {"choi',
        'ces":[{"delta":{"content":"lo"}}]}\n\n',
        'data: [DONE]\n\n',
      ],
    }));
    const { stream } = await createGroqModel({ apiKey: 'k', model: 'm' }, fetchImpl).generateContentStream('p');

    const pieces = [];
    for await (const chunk of stream) pieces.push(chunk.text());
    expect(pieces).toEqual(['Hel', 'lo']);
  });

  it('turns a retired model into a 404 so the chain moves on', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(fakeResponse({
      status: 400,
      json: { error: { message: 'The model `old` has been decommissioned' } },
    }));
    await expect(createGroqModel({ apiKey: 'k', model: 'old' }, fetchImpl).generateContent('p'))
      .rejects.toMatchObject({ status: 404 });
  });

  it('passes on the retry-after delay from a 429', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(fakeResponse({
      status: 429,
      headers: { 'retry-after': '7' },
      json: { error: { message: 'Rate limit reached on requests per minute (RPM)' } },
    }));
    await expect(createGroqModel({ apiKey: 'k', model: 'm' }, fetchImpl).generateContent('p'))
      .rejects.toMatchObject({ status: 429, retryAfterMs: 7000 });
  });
});

describe('Groq daily limit', () => {
  it('skips a Groq model that hit its daily limit and falls back', async () => {
    const dailyErr = Object.assign(new Error('[429 Groq] Rate limit reached on requests per day (RPD)'), { status: 429, retryAfterMs: 3_600_000 });
    const groq = { name: uniqueName('groq:daily'), model: { generateContent: jest.fn().mockRejectedValue(dailyErr) } };
    const backup = { name: uniqueName('backup'), model: geminiLike('backup answer') };

    expect(await generateWithRetry([groq, backup], 'p')).toBe('backup answer');
    expect(await generateWithRetry([groq, backup], 'p')).toBe('backup answer');
    expect(groq.model.generateContent).toHaveBeenCalledTimes(1); // cooled down on the second call
  });
});

describe('an overloaded model (503 high demand)', () => {
  const overloaded = () => Object.assign(
    new Error('[503 Service Unavailable] This model is currently experiencing high demand.'),
    { status: 503 },
  );

  it('moves to the next model at once instead of retrying, then tries the busy one last', async () => {
    const busy = { name: uniqueName('busy-503'), model: { generateContent: jest.fn().mockRejectedValue(overloaded()) } };
    const backup = { name: uniqueName('backup-503'), model: geminiLike('backup answer') };

    const started = Date.now();
    expect(await generateWithRetry([busy, backup], 'p')).toBe('backup answer');
    expect(Date.now() - started).toBeLessThan(500); // no 1s backoff on the busy model
    expect(busy.model.generateContent).toHaveBeenCalledTimes(1);

    expect(await generateWithRetry([busy, backup], 'p')).toBe('backup answer');
    expect(busy.model.generateContent).toHaveBeenCalledTimes(1); // second request went to the backup first
  });

  it('still retries the last model once, since there is nothing to fall back to', async () => {
    const only = {
      name: uniqueName('only-503'),
      model: { generateContent: jest.fn().mockRejectedValueOnce(overloaded()).mockResolvedValue({
        response: { promptFeedback: undefined, candidates: [{ finishReason: 'STOP' }], text: () => 'second try' },
      }) },
    };
    expect(await generateWithRetry([only], 'p')).toBe('second try');
    expect(only.model.generateContent).toHaveBeenCalledTimes(2);
  });

  it('streams from the next model at once when the first is overloaded', async () => {
    const busy = { name: uniqueName('busy-503-stream'), model: { generateContentStream: jest.fn().mockRejectedValue(overloaded()) } };
    const backup = {
      name: uniqueName('backup-503-stream'),
      model: { generateContentStream: jest.fn().mockResolvedValue({ stream: (async function* s() { yield { text: () => 'ok' }; })() }) },
    };
    expect(await streamWithFallback([busy, backup], 'p', () => {})).toBe('ok');
    expect(busy.model.generateContentStream).toHaveBeenCalledTimes(1);
  });
});
