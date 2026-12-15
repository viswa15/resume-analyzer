// backend/middleware/rateLimiter.js
const rateLimit = require('express-rate-limit');

// Limits on signed-in routes count per account, not per IP address: several
// people testing from one office or campus network share an IP, and would
// otherwise share (and quickly exhaust) a single budget. These limiters run
// after requireAuth, so req.user is set; the IP is only a fallback.
const perAccount = (req) => (req.user?.id ? `user:${req.user.id}` : req.ip);

// Only FAILED sign-in/sign-up attempts count, so a group registering from the
// same network isn't blocked, while password guessing still is.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts. Please try again later.' },
});

// Every request here sends an email, so successful requests count too. Keyed by
// IP and email, so one person can't flood an inbox and one network can't spam many.
const emailCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email || '').trim().toLowerCase()}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many code requests. Please try again in a few minutes.' },
});

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many uploads. Please try again later.' },
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please slow down and try again shortly.' },
});

// Each spoken question is a transcribe call and usually a speak call.
const voiceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many voice requests. Please slow down and try again shortly.' },
});

// Feedback, including the public email-link endpoint (keyed by IP there).
const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too much feedback at once. Please try again in a few minutes.' },
});

const jobsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many job searches. Please try again in a few minutes.' },
});

const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: perAccount,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many exports. Please try again in a few minutes.' },
});

module.exports = { authLimiter, emailCodeLimiter, uploadLimiter, aiLimiter, voiceLimiter, feedbackLimiter, jobsLimiter, exportLimiter };
