// backend/controllers/accountController.js
// The signed-in user's own account: profile, password, daily AI usage, a copy
// of all their data, and deleting the account.
const bcrypt = require('bcryptjs');
const db = require('../db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { authLog, toPublicUser, SALT_ROUNDS } = require('./authController');
const { getUsage } = require('../services/usageService');

const loadUser = async (id) => {
  const { rows } = await db.query('SELECT * FROM users WHERE id = $1;', [id]);
  if (!rows[0]) throw new ApiError(404, 'User not found.');
  return rows[0];
};

const accountView = async (user) => ({
  ...toPublicUser(user),
  hasPassword: Boolean(user.password_hash),
  hasGoogle: Boolean(user.google_sub),
  usage: await getUsage(user),
});

/** GET /api/account */
const getAccount = asyncHandler(async (req, res) => {
  res.status(200).json(await accountView(await loadUser(req.user.id)));
});

/** PATCH /api/account: change the display name. */
const updateProfile = asyncHandler(async (req, res) => {
  const { rows } = await db.query('UPDATE users SET name = $1 WHERE id = $2 RETURNING *;', [req.body.name, req.user.id]);
  if (!rows[0]) throw new ApiError(404, 'User not found.');
  res.status(200).json(await accountView(rows[0]));
});

/**
 * POST /api/account/password: change the password, given the current one.
 * Accounts without a password add one through the emailed-code reset flow
 * instead, so a stolen session alone can't attach a password to them.
 */
const changePassword = asyncHandler(async (req, res) => {
  const user = await loadUser(req.user.id);
  if (!user.password_hash) {
    throw new ApiError(400, 'This account has no password yet. Use "Add a password" to set one with an emailed code.');
  }
  if (!(await bcrypt.compare(req.body.currentPassword, user.password_hash))) {
    authLog('sign-in failed', { method: 'password change', userId: user.id, reason: 'wrong current password' });
    throw new ApiError(400, 'Your current password is incorrect.');
  }
  const passwordHash = await bcrypt.hash(req.body.newPassword, SALT_ROUNDS);
  await db.query('UPDATE users SET password_hash = $1 WHERE id = $2;', [passwordHash, user.id]);
  authLog('password changed', { userId: user.id });
  res.status(204).end();
});

/**
 * GET /api/account/export: everything stored about the user, as one JSON file.
 * Left out: the password hash, the Google account id, search embeddings (only
 * numbers derived from resume text that is included anyway) and the secret
 * unsubscribe tokens.
 */
const exportData = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const user = await loadUser(userId);
  const [resumes, chat, applications, matches, searches] = await Promise.all([
    db.query('SELECT * FROM resumes WHERE user_id = $1 ORDER BY uploaded_at;', [userId]),
    db.query('SELECT * FROM chat_messages WHERE user_id = $1 ORDER BY created_at;', [userId]),
    db.query('SELECT * FROM applications WHERE user_id = $1 ORDER BY created_at;', [userId]),
    db.query('SELECT * FROM match_history WHERE user_id = $1 ORDER BY created_at;', [userId]),
    db.query('SELECT * FROM saved_searches WHERE user_id = $1 ORDER BY created_at;', [userId]),
  ]);
  const withoutToken = ({ unsubscribe_token, ...rest }) => rest; // eslint-disable-line camelcase, no-unused-vars

  const data = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.created_at,
      emailVerifiedAt: user.email_verified_at,
      hasPassword: Boolean(user.password_hash),
      signsInWithGoogle: Boolean(user.google_sub),
    },
    resumes: resumes.rows,
    chatMessages: chat.rows,
    applications: applications.rows,
    jdMatchHistory: matches.rows,
    savedSearches: searches.rows.map(withoutToken),
  };

  authLog('data exported', { userId });
  res.setHeader('Content-Disposition', `attachment; filename="shortlist-data-${new Date().toISOString().slice(0, 10)}.json"`);
  res.status(200).json(data);
});

/**
 * DELETE /api/account: deletes the account and everything in it. Confirmed by
 * typing the account's email. Resumes, chats, applications, matches, searches
 * and embeddings go with it (ON DELETE CASCADE); pending email codes are
 * removed too. Usage counts stay, with the user id cleared.
 */
const deleteAccount = asyncHandler(async (req, res) => {
  const user = await loadUser(req.user.id);
  if (req.body.confirmEmail !== String(user.email).toLowerCase()) {
    throw new ApiError(400, 'Type your account email exactly to confirm.');
  }
  await db.query('DELETE FROM email_codes WHERE LOWER(email) = $1;', [String(user.email).toLowerCase()]);
  await db.query('DELETE FROM users WHERE id = $1;', [user.id]);
  authLog('account deleted', { userId: user.id });
  res.status(204).end();
});

module.exports = { getAccount, updateProfile, changePassword, exportData, deleteAccount };
