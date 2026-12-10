// backend/tests/aiTimeout.test.js
// Short limits so the tests run fast; read when geminiClient loads.
process.env.AI_ATTEMPT_TIMEOUT_MS = '100';
process.env.AI_TOTAL_TIMEOUT_MS = '250';

const { generateWithRetry, streamWithFallback } = require('../utils/geminiClient');
const ApiError = require('../utils/ApiError');

let n = 0;
const uniqueName = (label) => `${label}-${(n += 1)}`;

const never = () => new Promise(() => {});
const hangingModel = () => ({ generateContent: jest.fn(never) });
const replyingModel = (text) => ({
  generateContent: jest.fn().mockResolvedValue({
    response: { promptFeedback: undefined, candidates: [{ finishReason: 'STOP' }], text: () => text },
  }),
});

describe('AI call time limits', () => {
  it('moves on to the next model when one hangs, without retrying the hung one', async () => {
    const hung = { name: uniqueName('hung'), model: hangingModel() };
    const ok = { name: uniqueName('ok'), model: replyingModel('done') };

    await expect(generateWithRetry([hung, ok], 'p')).resolves.toBe('done');
    expect(hung.model.generateContent).toHaveBeenCalledTimes(1);
  });

  it('returns a 504 when every model hangs', async () => {
    const chain = [{ name: uniqueName('hung-a'), model: hangingModel() }];
    const err = await generateWithRetry(chain, 'p').catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err.statusCode ?? err.status).toBe(504);
  });

  it('stops after the overall limit however many models are configured', async () => {
    const chain = Array.from({ length: 6 }, () => ({ name: uniqueName('hung-many'), model: hangingModel() }));
    const started = Date.now();
    const err = await generateWithRetry(chain, 'p').catch((e) => e);

    expect(err.statusCode ?? err.status).toBe(504);
    expect(Date.now() - started).toBeLessThan(600); // 250ms budget, not 6 x 100ms + retries
    const called = chain.filter((entry) => entry.model.generateContent.mock.calls.length > 0).length;
    expect(called).toBeLessThan(6);
  });

  it('times out a stream that sends nothing, then streams from the next model', async () => {
    const silent = {
      name: uniqueName('silent-stream'),
      model: { generateContentStream: jest.fn().mockResolvedValue({ stream: { [Symbol.asyncIterator]: () => ({ next: never }) } }) },
    };
    const talking = {
      name: uniqueName('talking-stream'),
      model: { generateContentStream: jest.fn().mockResolvedValue({ stream: (async function* s() { yield { text: () => 'hi' }; })() }) },
    };
    const chunks = [];

    await expect(streamWithFallback([silent, talking], 'p', (c) => chunks.push(c))).resolves.toBe('hi');
    expect(chunks).toEqual(['hi']);
  });

  it('does not cut off a stream that is already sending text', async () => {
    const slowButAlive = {
      name: uniqueName('slow-stream'),
      model: {
        generateContentStream: jest.fn().mockResolvedValue({
          stream: (async function* s() {
            yield { text: () => 'a' };
            await new Promise((r) => setTimeout(r, 180)); // longer than the 100ms attempt limit
            yield { text: () => 'b' };
          })(),
        }),
      },
    };

    await expect(streamWithFallback([slowButAlive], 'p', () => {})).resolves.toBe('ab');
  });
});
