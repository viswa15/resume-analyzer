// backend/utils/cronAuth.js
// Scheduled jobs (GitHub Actions) call internal endpoints with
// "Authorization: Bearer <CRON_SECRET>".
const crypto = require('crypto');
const ApiError = require('./ApiError');

const secretMatches = (provided, expected) => {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Throws unless the request carries CRON_SECRET. Without a secret configured the endpoint doesn't exist. */
const assertCronSecret = (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new ApiError(404, 'Not found.');
  const provided = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!secretMatches(provided, secret)) throw new ApiError(401, 'Unauthorized.');
};

/** Where links in emails point: the frontend, and this API. */
const publicUrls = (req) => {
  const apiBaseUrl = (process.env.API_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const appUrl = (process.env.APP_URL || (process.env.CORS_ORIGIN || '').split(',')[0] || apiBaseUrl).trim().replace(/\/$/, '');
  return { apiBaseUrl, appUrl };
};

module.exports = { secretMatches, assertCronSecret, publicUrls };
