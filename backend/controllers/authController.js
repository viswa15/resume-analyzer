// backend/controllers/authController.js
const bcrypt = require('bcryptjs');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../utils/jwt');
const { issueCode, verifyCode } = require('../services/emailCodeService');
const { verifyGoogleCredential } = require('../services/googleAuthService');

const SALT_ROUNDS = 10;

const toPublicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  createdAt: user.created_at,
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

  res.status(202).json({ verificationRequired: true, email });
});

/**
 * Step 2 of sign-up: confirms the emailed code and creates the account.
 */
const verifyRegistration = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  const { payload } = await verifyCode({ email, purpose: 'signup', code });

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
    throw new ApiError(401, 'Invalid email or password.');
  }
  if (!user.password_hash) {
    throw new ApiError(401, 'This account has no password. Sign in with Google or with an email code.');
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  res.status(200).json(sessionFor(user));
});

/**
 * Passwordless login, step 1: emails a code if the account exists.
 * The response is the same either way, so it can't be used to find registered emails.
 */
const requestLoginCode = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (await findUserByEmail(email)) {
    await issueCode({ email, purpose: 'login' });
  }
  res.status(200).json({ sent: true, email });
});

/**
 * Passwordless login, step 2: confirms the code and returns a JWT.
 */
const verifyLoginCode = asyncHandler(async (req, res) => {
  const { email, code } = req.body;
  await verifyCode({ email, purpose: 'login', code });

  const { rows } = await db.query(
    `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW())
     WHERE LOWER(email) = $1
     RETURNING id, email, name, created_at;`,
    [email]
  );
  if (rows.length === 0) {
    throw new ApiError(400, 'This code has expired. Please request a new one.');
  }

  res.status(200).json(sessionFor(rows[0]));
});

/**
 * Signs in (or signs up) with a Google ID token. An existing account with the same
 * verified email is linked to the Google account rather than duplicated.
 */
const googleSignIn = asyncHandler(async (req, res) => {
  const google = await verifyGoogleCredential(req.body.credential);

  const { rows: bySub } = await db.query('SELECT * FROM users WHERE google_sub = $1;', [google.sub]);
  if (bySub[0]) {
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
    return res.status(200).json({ ...sessionFor(rows[0]), created: false });
  }

  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, name, google_sub, email_verified_at)
     VALUES ($1, NULL, $2, $3, NOW())
     RETURNING id, email, name, created_at;`,
    [google.email, google.name, google.sub]
  );
  res.status(201).json({ ...sessionFor(rows[0]), created: true });
});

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

module.exports = { register, verifyRegistration, login, requestLoginCode, verifyLoginCode, googleSignIn, me };
