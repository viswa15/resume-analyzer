// backend/instrument.js
// Sentry error tracking. Loaded first in server.js, before express and the
// rest of the app, so Sentry can hook into them. Does nothing unless
// SENTRY_DSN is set, so local runs and tests are unaffected.
require('dotenv').config();
const Sentry = require('@sentry/node');

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: process.env.RENDER_GIT_COMMIT, // set by Render on every deploy
    // Performance traces for a sample of requests. 10% keeps us well inside
    // the free plan; raise it while investigating something slow.
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    // No IP addresses, cookies or request bodies: resumes are personal data.
    sendDefaultPii: false,
  });
}

module.exports = Sentry;
