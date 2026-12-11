// backend/services/emailCodeService.js
// Six-digit codes emailed for sign-up verification, passwordless login and password resets.
// Codes are stored as an HMAC (keyed with JWT_SECRET), expire after 10 minutes,
// allow 5 wrong guesses, and can be re-sent once a minute.

const crypto = require('crypto');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { jwtSecret, isProduction } = require('../config/env');
const { sendEmail, isEmailConfigured } = require('./emailService');

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;

const generateCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

const hashCode = (email, purpose, code) =>
  crypto.createHmac('sha256', jwtSecret).update(`${email}:${purpose}:${code}`).digest('hex');

const INTROS = {
  signup: 'Use this code to finish creating your Shortlist account:',
  login: 'Use this code to sign in to Shortlist:',
  reset: 'Use this code to set a new password for your Shortlist account:',
};

const buildEmail = (purpose, code) => {
  const intro = INTROS[purpose];
  const footer = `The code expires in ${CODE_TTL_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`;
  return {
    subject: `${code} is your Shortlist code`,
    text: `${intro}\n\n${code}\n\n${footer}`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#18181b">
  <p style="margin:0 0 16px">${intro}</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 16px">${code}</p>
  <p style="margin:0;color:#71717a;font-size:13px">${footer}</p>
</div>`,
  };
};

/**
 * Creates a new code (replacing any unused one) and emails it.
 * @param {{ email: string, purpose: 'signup'|'login'|'reset', payload?: object }} args
 */
const issueCode = async ({ email, purpose, payload = null }) => {
  const { rows: recent } = await db.query(
    `SELECT created_at FROM email_codes
     WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL
       AND created_at > NOW() - ($3 || ' seconds')::interval
     ORDER BY created_at DESC LIMIT 1;`,
    [email, purpose, String(RESEND_COOLDOWN_SECONDS)]
  );
  if (recent.length > 0) {
    throw new ApiError(429, 'A code was just sent. Please wait a minute before asking for another.');
  }

  if (!isEmailConfigured() && isProduction) {
    throw new ApiError(503, 'Email codes are unavailable right now. Please try again later.');
  }

  const code = generateCode();

  // Only the newest code works: retire any earlier unused ones.
  await db.query(
    'UPDATE email_codes SET consumed_at = NOW() WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL;',
    [email, purpose]
  );
  await db.query(
    `INSERT INTO email_codes (email, purpose, code_hash, payload, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' minutes')::interval);`,
    [email, purpose, hashCode(email, purpose, code), payload ? JSON.stringify(payload) : null, String(CODE_TTL_MINUTES)]
  );

  if (!isEmailConfigured()) {
    // Local development without Resend: print the code so sign-up and login still work.
    logger.warn(`[dev] ${purpose} code for ${email}: ${code}`);
    return;
  }

  const { subject, text, html } = buildEmail(purpose, code);
  const sent = await sendEmail({ to: email, subject, text, html, from: process.env.AUTH_FROM_EMAIL });
  if (!sent) {
    throw new ApiError(502, "We couldn't send the code email. Please try again in a moment.");
  }
};

/**
 * Checks a code and marks it used. Returns the stored row (with payload) on success.
 * @param {{ email: string, purpose: 'signup'|'login'|'reset', code: string }} args
 */
const verifyCode = async ({ email, purpose, code }) => {
  const { rows } = await db.query(
    `SELECT id, code_hash, payload, attempts FROM email_codes
     WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1;`,
    [email, purpose]
  );
  const row = rows[0];
  if (!row) {
    throw new ApiError(400, 'This code has expired. Please request a new one.');
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    throw new ApiError(400, 'Too many wrong attempts. Please request a new code.');
  }

  const expected = Buffer.from(row.code_hash, 'hex');
  const actual = Buffer.from(hashCode(email, purpose, code), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) {
    await db.query('UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1;', [row.id]);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new ApiError(400, left > 0
      ? `That code is incorrect. ${left} ${left === 1 ? 'try' : 'tries'} left.`
      : 'Too many wrong attempts. Please request a new code.');
  }

  // Consume atomically, so two parallel requests can't both use one code.
  const { rows: consumed } = await db.query(
    'UPDATE email_codes SET consumed_at = NOW() WHERE id = $1 AND consumed_at IS NULL RETURNING id;',
    [row.id]
  );
  if (consumed.length === 0) {
    throw new ApiError(400, 'This code has already been used. Please request a new one.');
  }
  return { payload: row.payload };
};

module.exports = { issueCode, verifyCode, generateCode, hashCode, MAX_ATTEMPTS, CODE_TTL_MINUTES };
