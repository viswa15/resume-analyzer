// backend/utils/geminiClient.js
const logger = require('./logger');
const ApiError = require('./ApiError');
const { createRateLimiter } = require('./rateLimiter');
const { createGroqModel } = require('./groqModel');
const { recordModelCall } = require('../services/aiCallLog');

// Errors worth retrying on the SAME model: transient server/network failures.
// Not retried: 400/401/403/404 and JSON-parse/validation errors - those are
// permanent for a given request and retrying would just waste quota and time.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRYABLE_MESSAGE = /fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network|timeout/i;

// Self-throttle outbound Gemini calls to (at most) this many per rolling
// minute PER MODEL, shared across every service in the process. Override
// with GEMINI_RPM_LIMIT if your key's actual per-minute quota is different
// (shown in a 429 error body, or https://ai.google.dev/gemini-api/docs/rate-limits).
const RPM_LIMIT = Number(process.env.GEMINI_RPM_LIMIT) || 5;
// Groq's free tier allows more requests per minute than Gemini's; check your
// limits at https://console.groq.com/settings/limits and set GROQ_RPM_LIMIT.
const GROQ_RPM_LIMIT = Number(process.env.GROQ_RPM_LIMIT) || 30;
const limiters = new Map(); // model name -> rate limiter
const limiterFor = ({ name, rpm }) => {
  if (!limiters.has(name)) limiters.set(name, createRateLimiter(rpm || RPM_LIMIT, 60_000));
  return limiters.get(name);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Time limits for AI calls. Without them a hung provider request never
// settles and the user waits forever. Starting values, not measured ones:
// tune them from the "AI call" timing logs below (aim for about 2x the
// 95th-percentile duration per attempt).
//  - per attempt: one call to one model. A timed-out model is not retried
//    (a hung model tends to hang again); we fall forward to the next one.
//  - overall: everything for one request, including rate-limit waits,
//    backoff and fallbacks, so the worst case stays bounded however many
//    models are configured.
const ATTEMPT_TIMEOUT_MS = Number(process.env.AI_ATTEMPT_TIMEOUT_MS) || 45_000;
const TOTAL_TIMEOUT_MS = Number(process.env.AI_TOTAL_TIMEOUT_MS) || 90_000;
const TIMEOUT_MESSAGE = 'The AI service took too long to respond. Please try again in a moment.';

const timeoutError = (name, ms) => {
  const err = new Error(`AI call to "${name}" timed out after ${Math.round(ms / 1000)}s`);
  err.name = 'AITimeout';
  err.isTimeout = true;
  return err;
};

// Rejects if `promise` hasn't settled within ms. The underlying request is
// not aborted (the SDKs don't all accept a signal), but its result is ignored.
const withTimeout = (promise, ms, name) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(timeoutError(name, ms)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

// One structured line per AI call attempt, so durations can be compared per
// model and the timeouts above set from real numbers.
const logAttempt = (level, { name, label, ms, outcome, attempt, status, message, position }) => {
  recordModelCall({ model: name, label: label || 'generate', outcome, status, position, durationMs: ms });
  logger[level](`AI call ${outcome}: ${label || 'generate'} on "${name}" in ${ms}ms`, {
    aiCall: true,
    model: name,
    label: label || 'generate',
    durationMs: ms,
    outcome,
    attempt: attempt + 1,
    ...(status ? { status } : {}),
    ...(message ? { message } : {}),
  });
};

const extractStatus = (err) => {
  if (err.status) return Number(err.status);
  const match = (err.message || '').match(/\[(\d{3})\s/);
  return match ? Number(match[1]) : undefined;
};

// Google's 429 body includes a RetryInfo entry like {"retryDelay":"24s"} -
// either as err.errorDetails (structured, when the SDK parses it) or only
// inline in err.message (what we've actually observed from this SDK
// version). Read both so we back off for as long as Google actually asked,
// instead of guessing with fixed exponential backoff.
const extractRetryDelayMs = (err) => {
  if (err.retryAfterMs) return err.retryAfterMs; // Groq's retry-after header
  const fromDetails = Array.isArray(err.errorDetails)
    ? err.errorDetails.find((d) => d['@type'] && d['@type'].includes('RetryInfo'))
    : undefined;
  const raw = fromDetails?.retryDelay || (err.message || '').match(/"retryDelay":"([\d.]+)s"/)?.[1] + 's';
  const match = /^([\d.]+)s$/.exec(raw || '');
  return match ? Math.round(parseFloat(match[1]) * 1000) : undefined;
};

// Google's 429 quota-violation body names which quota was hit via
// "quotaId":"...PerDay..." vs "...PerMinute.../PerProjectPerModel...". This
// matters: a per-minute 429 is worth one patient retry, but a per-DAY 429
// (we've seen limits as low as 20/day on the free tier for some models)
// will not clear up for hours - it resets once a day. Retrying that just
// burns more of an already-exhausted daily budget for no chance of success.
// Groq words it as "... on requests per day (RPD)" or "tokens per day (TPD)".
const isDailyQuotaError = (err) => /PerDay|per day|\((RPD|TPD)\)/i.test(err.message || '');
// Google returns 404 when a model name is invalid OR has been withdrawn
// from this key/tier ("no longer available to new users") - either way,
// retrying the same model name can never succeed; only a different model
// name can.
const isModelUnavailableError = (err, status) => status === 404;

// Once we've seen a daily-quota 429 for a given model, don't even attempt
// another live call to it until the quota should have reset - every attempt
// in between is a wasted request (and on a 20/day budget, wasted requests
// are expensive). Free-tier daily quotas reset around midnight Pacific time;
// PACIFIC_UTC_OFFSET_HOURS assumes PDT (UTC-7) and can be off by an hour
// during PST (Nov-Mar), an acceptable margin for a soft cooldown like this.
const PACIFIC_UTC_OFFSET_HOURS = 7;
const nextPacificMidnightMs = () => {
  const shifted = new Date(Date.now() - PACIFIC_UTC_OFFSET_HOURS * 3600 * 1000);
  const nextMidnightShifted = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1, 0, 0, 0);
  return nextMidnightShifted + PACIFIC_UTC_OFFSET_HOURS * 3600 * 1000;
};
const dailyQuotaExhaustedUntil = new Map(); // model name -> timestamp ms
const DAILY_QUOTA_MESSAGE = "Today's free-tier AI request quota is used up on every configured model (Gemini resets daily, roughly at midnight Pacific time). Add another model to GEMINI_MODEL or GROQ_MODEL, or wait for the reset.";

const isCoolingDown = (name) => Date.now() < (dailyQuotaExhaustedUntil.get(name) || 0);

// Groq says exactly how long a daily limit lasts (retry-after); Gemini doesn't,
// so for Gemini we wait for its known reset time.
const markDailyQuotaExhausted = (name, err) => {
  dailyQuotaExhaustedUntil.set(name, err.retryAfterMs ? Date.now() + err.retryAfterMs : nextPacificMidnightMs());
};

/**
 * Reserves a rate-limit slot on chain[index] for a request. If that model is
 * at its per-minute limit but a later model in the chain has a free slot,
 * returns false so the caller moves on to it instead of queueing - this is
 * what lets several users be served at once rather than one after another.
 * Only when every remaining model is busy does it wait here for a slot.
 * @returns {Promise<boolean>} true = slot reserved on this model; false = use a later one
 */
const reserveSlot = async (chain, index) => {
  const limiter = limiterFor(chain[index]);
  if (limiter.tryAcquire()) return true;

  const laterHasRoom = chain
    .slice(index + 1)
    .some((entry) => !isCoolingDown(entry.name) && limiterFor(entry).hasCapacity());
  if (laterHasRoom) {
    logger.info(`AI model "${chain[index].name}" is at its per-minute limit, using the next model with free capacity`);
    return false;
  }

  await limiter.acquire();
  return true;
};

/**
 * Groq models to append after the Gemini ones. Empty unless GROQ_API_KEY is set.
 * Model ids change over time; see https://console.groq.com/docs/models.
 */
const splitNames = (value) => value.split(',').map((s) => s.trim()).filter(Boolean);
const geminiModelNames = () => splitNames(process.env.GEMINI_MODEL || 'gemini-flash-latest');
const groqModelNames = () => (process.env.GROQ_API_KEY ? splitNames(process.env.GROQ_MODEL || 'openai/gpt-oss-120b,qwen/qwen3.8-27b') : []);

const buildGroqEntries = (generationConfig) => {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return [];
  return groqModelNames().map((model) => ({
    name: `groq:${model}`,
    rpm: GROQ_RPM_LIMIT,
    model: createGroqModel({ apiKey, model, generationConfig }),
  }));
};

/**
 * Builds an ordered list of { name, model } from a comma-separated
 * GEMINI_MODEL env var (a single value still works fine - it's just a
 * one-item list). generateWithRetry walks this list in order, falling
 * forward to the next entry when the current one is unavailable (404),
 * has exhausted its daily quota (429/PerDay), or keeps failing transiently
 * after its own retries - so one bad/exhausted/withdrawn model doesn't take
 * the whole feature down.
 *
 * @param {import('@google/generative-ai').GoogleGenerativeAI} genAI
 * @param {object} [generationConfig]
 */
const buildModelChain = (genAI, generationConfig) => {
  const geminiEntries = geminiModelNames().map((name) => ({
    name,
    model: genAI.getGenerativeModel(generationConfig ? { model: name, generationConfig } : { model: name }),
  }));
  return [...geminiEntries, ...buildGroqEntries(generationConfig)];
};

// Maps the last error seen after every model in the chain failed onto the
// user-facing ApiError (or rethrows the original for unrecognised failures).
const buildFinalError = (lastErr) => {
  if (lastErr instanceof ApiError) return lastErr;
  if (lastErr && lastErr.isTimeout) return new ApiError(504, TIMEOUT_MESSAGE);
  const status = extractStatus(lastErr || {});
  if (status === 429) {
    return new ApiError(429, 'The AI service is rate-limited right now (a per-minute quota was exceeded on every configured model). Please wait about a minute and try again.');
  }
  if (!status || status >= 500) {
    return new ApiError(503, 'The AI service is temporarily unavailable right now across every configured model. Please try again in a moment.');
  }
  return lastErr;
};

/**
 * Calls model.generateContent(prompt) across an ordered chain of models
 * (from buildModelChain), with:
 *  - per-model rate limiting so we don't self-inflict 429s under concurrent load
 *  - automatic fallback to the next configured model on a withdrawn/invalid
 *    model (404), an exhausted daily quota (429/PerDay), or repeated
 *    transient failures (5xx/network) on the current one
 *  - a single retry for a per-minute 429, waiting however long Google's
 *    RetryInfo said to (capped, so one request can't hang for a full minute)
 *  - logging of safety blocks / non-STOP finish reasons, so a truncated or
 *    blocked response is diagnosable instead of just failing JSON.parse
 *    downstream with no context
 *
 * @param {{ name: string, model: import('@google/generative-ai').GenerativeModel }[]} chain
 * @param {string} prompt
 * @param {{ maxRetries?: number }} [opts] retries attempted on EACH model before falling forward
 * @returns {Promise<string>} the raw response text
 */
const generateWithRetry = async (chain, prompt, { maxRetries = 1, label } = {}) => {
  if (!chain.length) throw new Error('No Gemini model configured (GEMINI_MODEL is empty).');

  let lastErr;
  const startedAt = Date.now();
  const remainingMs = () => TOTAL_TIMEOUT_MS - (Date.now() - startedAt);

  for (let modelIndex = 0; modelIndex < chain.length; modelIndex += 1) {
    const { name, model } = chain[modelIndex];
    const hasFallback = modelIndex < chain.length - 1;
    const fallbackNote = hasFallback ? ', falling back to the next configured model' : '';

    if (isCoolingDown(name)) {
      lastErr = new ApiError(429, DAILY_QUOTA_MESSAGE);
      continue;
    }

    let usedRateLimitRetry = false;
    let brokeToNextModel = false;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (attempt === 0) {
        if (!(await reserveSlot(chain, modelIndex))) {
          brokeToNextModel = true;
          break;
        }
      } else {
        await limiterFor(chain[modelIndex]).acquire();
      }

      if (remainingMs() <= 0) {
        logger.error(`AI request gave up after ${TOTAL_TIMEOUT_MS}ms overall`, { aiCall: true, label: label || 'generate', outcome: 'budget_exhausted' });
        throw new ApiError(504, TIMEOUT_MESSAGE);
      }

      const attemptStart = Date.now();
      try {
        const response = await withTimeout(
          model.generateContent(prompt).then((result) => result.response),
          Math.min(ATTEMPT_TIMEOUT_MS, remainingMs()),
          name,
        );

        const blockReason = response.promptFeedback && response.promptFeedback.blockReason;
        if (blockReason) {
          const blockedErr = new Error(`Gemini blocked the request before generating a response (reason: ${blockReason}).`);
          blockedErr.name = 'GeminiSafetyBlock';
          throw blockedErr;
        }

        const text = response.text();
        const candidate = response.candidates && response.candidates[0];
        const finishReason = candidate && candidate.finishReason;

        if (finishReason && finishReason !== 'STOP') {
          // e.g. MAX_TOKENS (truncated output -> invalid JSON downstream) or
          // SAFETY/RECITATION (blocked mid-generation). Logged so a JSON
          // parse failure right after this in the caller can be traced back.
          logger.warn(`Gemini response from "${name}" finished with reason "${finishReason}" instead of STOP`, {
            finishReason,
            textLength: text.length, // no text preview: it can contain resume details, and logs leave the server
          });
        }

        logAttempt('info', { name, label, ms: Date.now() - attemptStart, outcome: 'ok', attempt, position: modelIndex });
        return text;
      } catch (err) {
        lastErr = err;
        const status = extractStatus(err);
        const isRateLimit = status === 429;
        logAttempt('warn', { name, label, ms: Date.now() - attemptStart, outcome: err.isTimeout ? 'timeout' : 'error', attempt, status, message: err.message, position: modelIndex });

        if (err.isTimeout) {
          logger.error(`AI call to "${name}" timed out${fallbackNote}`, { message: err.message });
          brokeToNextModel = true;
          break;
        }

        if (isRateLimit && isDailyQuotaError(err)) {
          markDailyQuotaExhausted(name, err);
          logger.error(`Gemini daily free-tier quota exhausted for "${name}"${fallbackNote}`, {
            message: err.message,
            resetsAt: new Date(dailyQuotaExhaustedUntil.get(name)).toISOString(),
          });
          brokeToNextModel = true;
          break;
        }

        if (isModelUnavailableError(err, status)) {
          logger.error(`Gemini model "${name}" is unavailable (404)${fallbackNote}`, { message: err.message });
          brokeToNextModel = true;
          break;
        }

        const isRetryable = RETRYABLE_STATUS.has(status) || RETRYABLE_MESSAGE.test(err.message || '');
        const exhaustedOnThisModel = isRateLimit ? usedRateLimitRetry : attempt === maxRetries;

        if (!isRetryable || exhaustedOnThisModel) {
          logger.error(`Gemini call to "${name}" failed after ${attempt + 1} attempt(s)${fallbackNote}`, {
            message: err.message,
            name: err.name,
            status,
          });
          brokeToNextModel = true;
          break;
        }

        let backoffMs;
        if (isRateLimit) {
          usedRateLimitRetry = true;
          backoffMs = Math.min(extractRetryDelayMs(err) || 5000, 20_000);
        } else {
          backoffMs = Math.round(1000 * 2 ** attempt + Math.random() * 300);
        }

        backoffMs = Math.max(0, Math.min(backoffMs, remainingMs()));
        logger.warn(`Gemini call to "${name}" failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${backoffMs}ms`, {
          message: err.message,
          status,
        });
        await sleep(backoffMs);
      }
    }

    if (!brokeToNextModel) break; // shouldn't happen, but avoid an infinite loop
  }

  // Every model in the chain failed.
  throw buildFinalError(lastErr);
};

/**
 * Streaming counterpart of generateWithRetry: calls onChunk(text) for each
 * piece of the response as it arrives and resolves with the full text.
 *
 * Fallback rules differ slightly, because a stream can't be "un-sent": while
 * NOTHING has been emitted yet, failures fall through to the next model in the
 * chain exactly like generateWithRetry (with one patient retry for a
 * per-minute 429). Once the first chunk has gone out, a failure is thrown
 * as-is - switching models mid-answer would splice two different responses.
 *
 * @param {{ name: string, model: import('@google/generative-ai').GenerativeModel }[]} chain
 * @param {string} prompt
 * @param {(text: string) => void} onChunk
 * @returns {Promise<string>} the full response text
 */
const streamWithFallback = async (chain, prompt, onChunk, { label = 'stream' } = {}) => {
  if (!chain.length) throw new Error('No Gemini model configured (GEMINI_MODEL is empty).');

  let lastErr;
  const startedAt = Date.now();
  const remainingMs = () => TOTAL_TIMEOUT_MS - (Date.now() - startedAt);

  for (let modelIndex = 0; modelIndex < chain.length; modelIndex += 1) {
    const { name, model } = chain[modelIndex];
    if (isCoolingDown(name)) {
      lastErr = new ApiError(429, DAILY_QUOTA_MESSAGE);
      continue;
    }

    let usedRateLimitRetry = false;
    let emitted = false;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt === 0) {
        if (!(await reserveSlot(chain, modelIndex))) break; // a later model has room
      } else {
        await limiterFor(chain[modelIndex]).acquire();
      }

      if (remainingMs() <= 0) {
        logger.error(`AI stream gave up after ${TOTAL_TIMEOUT_MS}ms overall`, { aiCall: true, label, outcome: 'budget_exhausted' });
        throw new ApiError(504, TIMEOUT_MESSAGE);
      }

      // The time limit covers the wait for the FIRST chunk only: once text is
      // flowing the model is clearly alive, and a long answer is legitimate.
      const attemptStart = Date.now();
      const firstChunkDeadline = Math.min(ATTEMPT_TIMEOUT_MS, remainingMs());
      try {
        const result = await withTimeout(model.generateContentStream(prompt), firstChunkDeadline, name);
        const iterator = result.stream[Symbol.asyncIterator]();
        let full = '';
        let firstChunkMs;
        for (;;) {
          const next = emitted
            ? await iterator.next()
            : await withTimeout(iterator.next(), Math.max(1, firstChunkDeadline - (Date.now() - attemptStart)), name);
          if (next.done) break;
          const piece = next.value.text();
          if (!piece) continue;
          if (!emitted) firstChunkMs = Date.now() - attemptStart;
          emitted = true;
          full += piece;
          onChunk(piece);
        }
        recordModelCall({ model: name, label, outcome: 'ok', position: modelIndex, durationMs: Date.now() - attemptStart });
        logger.info(`AI call ok: ${label} on "${name}" in ${Date.now() - attemptStart}ms (first chunk ${firstChunkMs ?? '-'}ms)`, {
          aiCall: true, model: name, label, durationMs: Date.now() - attemptStart, firstChunkMs, outcome: 'ok', attempt: attempt + 1,
        });
        return full;
      } catch (err) {
        if (emitted) throw err; // mid-stream failure: cannot switch models now.
        lastErr = err;
        const status = extractStatus(err);
        logAttempt('warn', { name, label, ms: Date.now() - attemptStart, outcome: err.isTimeout ? 'timeout' : 'error', attempt, status, message: err.message, position: modelIndex });
        if (err.isTimeout) {
          logger.error(`AI stream from "${name}" sent nothing before the time limit, trying the next model`, { message: err.message });
          break;
        }

        if (status === 429 && isDailyQuotaError(err)) {
          markDailyQuotaExhausted(name, err);
          logger.error(`Gemini daily free-tier quota exhausted for "${name}" (stream)`, { message: err.message });
          break;
        }
        if (isModelUnavailableError(err, status)) {
          logger.error(`Gemini model "${name}" is unavailable (404) (stream)`, { message: err.message });
          break;
        }

        const retryable = RETRYABLE_STATUS.has(status) || RETRYABLE_MESSAGE.test(err.message || '');
        const canRetry = attempt === 0 && (status === 429 ? !usedRateLimitRetry : true);
        if (!retryable || !canRetry) {
          logger.error(`Gemini stream from "${name}" failed`, { message: err.message, name: err.name, status });
          break;
        }

        if (status === 429) usedRateLimitRetry = true;
        const backoffMs = status === 429
          ? Math.min(extractRetryDelayMs(err) || 5000, 20_000)
          : Math.round(1000 + Math.random() * 300);
        logger.warn(`Gemini stream from "${name}" failed, retrying in ${backoffMs}ms`, { message: err.message, status });
        await sleep(backoffMs);
      }
    }
  }

  throw buildFinalError(lastErr);
};

/**
 * The configured model chain as the admin page shows it: order, per-minute
 * limit and how much of it is in use right now, and whether the model is
 * resting after hitting its daily quota. In-memory, so it covers this server
 * process since its last restart.
 */
const modelStatus = () => {
  const entries = [
    ...geminiModelNames().map((name) => ({ name, provider: 'gemini', rpm: RPM_LIMIT })),
    ...groqModelNames().map((model) => ({ name: `groq:${model}`, provider: 'groq', rpm: GROQ_RPM_LIMIT })),
  ];
  return entries.map((entry, position) => {
    const until = dailyQuotaExhaustedUntil.get(entry.name);
    return {
      name: entry.name,
      provider: entry.provider,
      position,
      rpmLimit: entry.rpm,
      usedThisMinute: limiters.has(entry.name) ? limiters.get(entry.name).inUse() : 0,
      dailyQuotaExhaustedUntil: until && until > Date.now() ? new Date(until).toISOString() : null,
    };
  });
};

module.exports = { buildModelChain, modelStatus, generateWithRetry, streamWithFallback, ATTEMPT_TIMEOUT_MS, TOTAL_TIMEOUT_MS };
