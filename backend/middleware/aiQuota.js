// backend/middleware/aiQuota.js
// Put on every route that calls the AI. Refuses the request once the user has
// used today's allowance, and records how each request went (for the
// allowance and the admin page). Only successful requests count, so a failed
// or timed-out AI call never costs the user part of their allowance.
const ApiError = require('../utils/ApiError');
const usage = require('../services/usageService');

// pool 'voice' uses the separate voice allowance (see usageService).
const aiQuota = (feature, pool = 'ai') => async (req, res, next) => {
  if (!usage.isTrackingOn() || !req.user) return next();
  try {
    if (!usage.isAdminEmail(req.user.email)) {
      const used = await usage.usedToday(req.user.id, pool);
      const limit = usage.limitFor(pool);
      if (used >= limit) {
        usage.recordEvent({ userId: req.user.id, feature, ok: false, status: 429 });
        return next(
          new ApiError(
            429,
            `You've used today's ${limit} ${pool === 'voice' ? 'voice' : 'AI'} actions. Your allowance resets at midnight UTC (5:30 AM IST).`,
            { used, limit, resetsAt: usage.nextResetAt() }
          )
        );
      }
    }
    const startedAt = Date.now();
    res.on('finish', () => {
      // usageFailure: a streamed response that failed after its 200 was sent.
      const failure = res.locals.usageFailure;
      const ok = !failure && res.statusCode < 400;
      usage.recordEvent({
        userId: req.user.id,
        feature,
        ok,
        status: failure ? failure.status : res.statusCode,
        durationMs: Date.now() - startedAt,
        error: ok ? null : failure?.message || res.locals.errorMessage,
      });
    });
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = aiQuota;
