// backend/controllers/authController.js
const bcrypt = require('bcryptjs');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../utils/jwt');
const { issueCode, verifyCode } = require('../services/emailCodeService');
const { verifyGoogleCredential } = require('../services/googleAuthService');
const logger = require('../utils/logger');
const { isAdminEmail } = require('../services/usageService');

/**
 * One log line per sign-in event, searchable as "auth:" in the log dashboard.
 * Users are identified by id only: no emails, names or codes in the logs.
 * @param {'signed in'|'sign-in failed'|'account created'|'sign-up started'|'login code requested'|'signed out'|'password reset requested'|'password reset'|'password changed'|'data exported'|'account deleted'} event
 */
const authLog = (event, { method, userId, reason } = {}) => {
  const level = event === 'sign-in failed' ? 'warn' : 'info';
  logger[level](`auth: ${event}${method ? ` (${method})` : ''}`, {
    authEvent: event.replace(/[\s-]+/g, '_'),
    ...(method ? { method } : {}),
    ...(userId != null ? { userId } : {}),
    ...(reason ? { reason } : {}),
  });
};

// Runs verifyCode and logs a failed attempt before passing the error on.
const checkCode = async ({ email, purpose, code }) => {
  try {
    return await verifyCode({ email, purpose, code });
  } catch (err) {
    const method = { signup: 'signup code', login: 'email code', reset: 'password reset code' }[purpose];
    authLog('sign-in failed', { method, reason: err.message });
    throw err;
  }
};

const SALT_ROUNDS = 10;

const toPublicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  createdAt: user.created_at,
  isAdmin: isAdminEmail(user.email),
});

const sessionFor = (user) => ({
  token: signToken({ sub: user.id, email: user.email }),
  user: toPublicUser(user),
});

const findUserByEmail = async (email) => {
  const { rows } = await db.query('SELECT * FROM users WHERE LOWER(email) = $1;', [email]);
  return rows[0];
};

/**
 * Step 1 of sign-up: checks the details and emails a 6-digit code.
 * No account exists until the code is confirmed (see verifyRegistration).
 */
const register = asyncHandler(async (req, res) => {
  const { email, password, name } = req.body;

  if (await findUserByEmail(email)) {
    throw new ApiError(409, 'An account with that email already exists.');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  await issueCode({ email, purpose: 'signup', payload: { name: name || null, passwordHash } });
  authLog('sign-up started', { method: 'password' });

  res.status(202).json({ verificationRequired: true, email });
});

/**
 * Step 2 of sign-up: confirms the emailed code and creates the account.
 */
const verifyRegistration = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  const { payload } = await checkCode({ email, purpose: 'signup', code });

  // Someone may have finished signing up with this email in the meantime.
  if (await findUserByEmail(email)) {
    throw new ApiError(409, 'An account with that email already exists. Please sign in.');
  }

  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, name, email_verified_at)
     VALUES ($1, $2, $3, NOW())
     RETURNING id, email, name, created_at;`,
    [email, payload?.passwordHash ?? null, payload?.name ?? null]
  );

  authLog('account created', { method: 'password', userId: rows[0].id });
  res.status(201).json(sessionFor(rows[0]));
});

/**
 * Logs an existing user in with email and password and returns a JWT.
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await findUserByEmail(email);

  // Deliberately vague on which part was wrong, to avoid leaking whether an email is registered.
  if (!user) {
    authLog('sign-in failed', { method: 'password', reason: 'no account with that email' });
    throw new ApiError(401, 'Invalid email or password.');
  }
  if (!user.password_hash) {
    authLog('sign-in failed', { method: 'password', userId: user.id, reason: 'account has no password' });
    throw new ApiError(401, 'This account has no password. Sign in with Google or with an email code.');
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    authLog('sign-in failed', { method: 'password', userId: user.id, reason: 'wrong password' });
    throw new ApiError(401, 'Invalid email or password.');
  }

  authLog('signed in', { method: 'password', userId: user.id });
  res.status(200).json(sessionFor(user));
});

/**
 * Passwordless login, step 1: emails a code if the account exists.
 * The response is the same either way, so it can't be used to find registered emails.
 */
const requestLoginCode = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await findUserByEmail(email);
  if (user) {
    await issueCode({ email, purpose: 'login' });
    authLog('login code requested', { userId: user.id });
  } else {
    authLog('login code requested', { reason: 'no account with that email, no code sent' });
  }
  res.status(200).json({ sent: true, email });
});

/**
 * Passwordless login, step 2: confirms the code and returns a JWT.
 */
const verifyLoginCode = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  await checkCode({ email, purpose: 'login', code });

  const { rows } = await db.query(
    `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW())
     WHERE LOWER(email) = $1
     RETURNING id, email, name, created_at;`,
    [email]
  );
  if (rows.length === 0) {
    throw new ApiError(400, 'This code has expired. Please request a new one.');
  }

  authLog('signed in', { method: 'email code', userId: rows[0].id });
  res.status(200).json(sessionFor(rows[0]));
});

/**
 * Signs in (or signs up) with a Google ID token. An existing account with the same
 * verified email is linked to the Google account rather than duplicated.
 */
const googleSignIn = asyncHandler(async (req, res) => {
  let google;
  try {
    google = await verifyGoogleCredential(req.body.credential);
  } catch (err) {
    authLog('sign-in failed', { method: 'google', reason: err.message });
    throw err;
  }

  const { rows: bySub } = await db.query('SELECT * FROM users WHERE google_sub = $1;', [google.sub]);
  if (bySub[0]) {
    authLog('signed in', { method: 'google', userId: bySub[0].id });
    return res.status(200).json({ ...sessionFor(bySub[0]), created: false });
  }

  const existing = await findUserByEmail(google.email);
  if (existing) {
    const { rows } = await db.query(
      `UPDATE users SET google_sub = $1, email_verified_at = COALESCE(email_verified_at, NOW()),
                        name = COALESCE(name, $2)
       WHERE id = $3
       RETURNING id, email, name, created_at;`,
      [google.sub, google.name, existing.id]
    );
    authLog('signed in', { method: 'google (linked to existing account)', userId: existing.id });
    return res.status(200).json({ ...sessionFor(rows[0]), created: false });
  }

  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, name, google_sub, email_verified_at)
     VALUES ($1, NULL, $2, $3, NOW())
     RETURNING id, email, name, created_at;`,
    [google.email, google.name, google.sub]
  );
  authLog('account created', { method: 'google', userId: rows[0].id });
  res.status(201).json({ ...sessionFor(rows[0]), created: true });
});

/**
 * Forgot password, step 1: emails a reset code if the account exists. Also how
 * a Google-only account adds a password. Same response either way, so it can't
 * be used to find registered emails.
 */
const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const user = await findUserByEmail(email);
  if (user) {
    await issueCode({ email, purpose: 'reset' });
    authLog('password reset requested', { userId: user.id });
  } else {
    authLog('password reset requested', { reason: 'no account with that email, no code sent' });
  }
  res.status(200).json({ sent: true, email });
});

/**
 * Forgot password, step 2: confirms the code, sets the new password and signs in.
 * Proving access to the inbox also verifies the email.
 */
const resetPassword = asyncHandler(async (req, res) => {
  const { email, code, password } = req.body;
  await checkCode({ email, purpose: 'reset', code });

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const { rows } = await db.query(
    `UPDATE users SET password_hash = $1, email_verified_at = COALESCE(email_verified_at, NOW())
     WHERE LOWER(email) = $2
     RETURNING id, email, name, created_at;`,
    [passwordHash, email]
  );
  if (rows.length === 0) {
    throw new ApiError(400, 'This code has expired. Please request a new one.');
  }

  authLog('password reset', { userId: rows[0].id });
  res.status(200).json(sessionFor(rows[0]));
});

/**
 * Records a sign-out. Sessions are JWTs held by the browser, so there is
 * nothing to revoke server-side; this exists so sign-outs appear in the logs.
 */
const logout = (req, res) => {
  authLog('signed out', { userId: req.user.id });
  res.status(204).end();
};

/**
 * Returns the currently authenticated user's profile.
 */
const me = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    'SELECT id, email, name, created_at FROM users WHERE id = $1;',
    [req.user.id]
  );
  if (rows.length === 0) {
    throw new ApiError(404, 'User not found.');
  }
  res.status(200).json(toPublicUser(rows[0]));
});

module.exports = {
  register,
  verifyRegistration,
  login,
  requestLoginCode,
  verifyLoginCode,
  googleSignIn,
  forgotPassword,
  resetPassword,
  logout,
  me,
  authLog,
  toPublicUser,
  SALT_ROUNDS,
};
