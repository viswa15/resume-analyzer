// backend/services/googleAuthService.js
// Verifies the ID token ("credential") that Google Identity Services gives the browser.
// Google's tokeninfo endpoint checks the signature and expiry; we check that the token
// was issued for this app and that Google has verified the email address.
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

const isGoogleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID);

/**
 * @param {string} credential the ID token from the Google button
 * @returns {Promise<{ sub: string, email: string, name: string|null }>}
 */
const verifyGoogleCredential = async (credential) => {
  if (!isGoogleConfigured()) {
    throw new ApiError(503, 'Google sign-in is not set up on this server.');
  }

  let info;
  try {
    const response = await fetch(`${TOKENINFO_URL}?id_token=${encodeURIComponent(credential)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new ApiError(401, 'Google sign-in failed. Please try again.');
    }
    info = await response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.error(`Google token check failed: ${err.message}`);
    throw new ApiError(502, "Couldn't reach Google to confirm the sign-in. Please try again.");
  }

  const allowedAudiences = process.env.GOOGLE_CLIENT_ID.split(',').map((id) => id.trim());
  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!allowedAudiences.includes(info.aud) || !VALID_ISSUERS.has(info.iss) || !info.sub || !info.email) {
    throw new ApiError(401, 'Google sign-in failed. Please try again.');
  }
  if (!emailVerified) {
    throw new ApiError(401, 'Your Google account email is not verified.');
  }
  if (Number(info.exp) * 1000 < Date.now()) {
    throw new ApiError(401, 'Google sign-in expired. Please try again.');
  }

  return { sub: info.sub, email: String(info.email).toLowerCase(), name: info.name || null };
};

module.exports = { verifyGoogleCredential, isGoogleConfigured };
