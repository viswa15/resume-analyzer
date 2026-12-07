// backend/utils/groqModel.js
//
// Adapter that makes a Groq-hosted model (OpenAI-compatible chat completions
// API) look like a Gemini GenerativeModel, so geminiClient's fallback chain,
// retries and rate limiting work on it unchanged. Only the two methods the
// chain uses are implemented: generateContent and generateContentStream.
//
// Errors are thrown with a numeric `status` (and `retryAfterMs` when Groq
// sends a retry-after header) so the chain's existing error handling applies:
// 429 = rate limited, 404 = model unavailable (try the next one), 5xx = retry.

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1/chat/completions';

const buildGroqError = async (response) => {
  let detail = '';
  try {
    const body = await response.json();
    detail = body?.error?.message || JSON.stringify(body);
  } catch {
    detail = response.statusText;
  }

  // A retired or misspelled model comes back as 404 (model_not_found) or 400
  // (model_decommissioned). Report both as 404 so the chain moves on to the
  // next model instead of failing the request.
  const modelGone = response.status === 404 || /decommissioned|model_not_found|does not exist/i.test(detail);
  const err = new Error(`[${modelGone ? 404 : response.status} Groq] ${detail}`);
  err.status = modelGone ? 404 : response.status;

  const retryAfterSeconds = Number(response.headers.get('retry-after'));
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    err.retryAfterMs = Math.round(retryAfterSeconds * 1000);
  }
  return err;
};

/**
 * @param {{ apiKey: string, model: string, generationConfig?: { responseMimeType?: string, maxOutputTokens?: number } }} opts
 * @param {typeof fetch} [fetchImpl] injectable for tests
 */
const createGroqModel = ({ apiKey, model, generationConfig = {} }, fetchImpl = fetch) => {
  const buildBody = (prompt, stream) => ({
    model,
    messages: [{ role: 'user', content: prompt }],
    stream,
    ...(generationConfig.maxOutputTokens ? { max_completion_tokens: generationConfig.maxOutputTokens } : {}),
    // Every JSON-returning prompt in this app says "JSON", which Groq's JSON mode requires.
    ...(generationConfig.responseMimeType === 'application/json' ? { response_format: { type: 'json_object' } } : {}),
  });

  const post = async (prompt, stream) => {
    const response = await fetchImpl(GROQ_BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(buildBody(prompt, stream)),
    });
    if (!response.ok) throw await buildGroqError(response);
    return response;
  };

  const generateContent = async (prompt) => {
    const response = await post(prompt, false);
    const data = await response.json();
    const choice = data.choices?.[0] || {};
    const text = choice.message?.content || '';
    // Mirror Gemini's response shape; "length" is Groq's equivalent of MAX_TOKENS.
    const finishReason = choice.finish_reason === 'length' ? 'MAX_TOKENS' : 'STOP';
    return {
      response: {
        promptFeedback: undefined,
        candidates: [{ finishReason }],
        text: () => text,
      },
    };
  };

  const generateContentStream = async (prompt) => {
    const response = await post(prompt, true);

    // Groq streams server-sent events: "data: {json}\n\n" lines, ending with "data: [DONE]".
    async function* stream() {
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const bytes of response.body) {
        buffer += decoder.decode(bytes, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') return;
          const piece = JSON.parse(payload).choices?.[0]?.delta?.content || '';
          if (piece) yield { text: () => piece };
        }
      }
    }

    return { stream: stream() };
  };

  return { generateContent, generateContentStream };
};

module.exports = { createGroqModel, GROQ_BASE_URL };
