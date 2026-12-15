// backend/controllers/feedbackController.js
const db = require('../db');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { assertCronSecret, publicUrls } = require('../utils/cronAuth');
const { runFeedbackReminders } = require('../services/feedbackService');
const usage = require('../services/usageService');

// The in-app prompt appears once the user has had this many successful AI
// actions (resume analyses, chats, matches, tailoring, cover letters, rewrites).
const PROMPT_AFTER_AI_ACTIONS = 3;

const TOKEN_PATTERN = /^[a-f0-9]{48}$/;

/** GET /api/feedback/status - whether to show the one-time in-app prompt. */
const getStatus = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT
       EXISTS (SELECT 1 FROM feedback f WHERE f.user_id = u.id) AS given,
       u.feedback_prompt_dismissed_at IS NOT NULL AS dismissed,
       (SELECT COUNT(*)::int FROM usage_events e WHERE e.user_id = u.id AND e.ok AND e.feature NOT LIKE 'voice%') AS "aiActions"
     FROM users u WHERE u.id = $1;`,
    [req.user.id]
  );
  const row = rows[0] || { given: false, dismissed: false, aiActions: 0 };
  res.status(200).json({
    given: row.given,
    showPrompt: !row.given && !row.dismissed && usage.isTrackingOn() && row.aiActions >= PROMPT_AFTER_AI_ACTIONS,
  });
});

/** POST /api/feedback - signed-in feedback from the menu or the prompt. */
const submit = asyncHandler(async (req, res) => {
  const { rating, comment, page, source } = req.body;
  const { rows } = await db.query(
    `INSERT INTO feedback (user_id, rating, comment, page, source)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, rating, comment, created_at;`,
    [req.user.id, rating, comment || null, page || null, source]
  );
  // Answering counts as seeing the prompt.
  await db.query('UPDATE users SET feedback_prompt_dismissed_at = COALESCE(feedback_prompt_dismissed_at, NOW()) WHERE id = $1;', [req.user.id]);
  res.status(201).json(rows[0]);
});

/** POST /api/feedback/prompt/dismiss - "Not now" or closing the prompt; it never returns. */
const dismissPrompt = asyncHandler(async (req, res) => {
  await db.query('UPDATE users SET feedback_prompt_dismissed_at = COALESCE(feedback_prompt_dismissed_at, NOW()) WHERE id = $1;', [req.user.id]);
  res.status(204).end();
});

const userForToken = async (token) => {
  if (!TOKEN_PATTERN.test(token || '')) return null;
  const { rows } = await db.query('SELECT id, name FROM users WHERE feedback_token = $1;', [token]);
  return rows[0] || null;
};

/**
 * POST /api/feedback/email - feedback from the reminder email's links, no
 * sign-in needed (the token is the credential). The page saves the rating as
 * soon as it opens, then the same row is updated if a comment follows.
 */
const submitFromEmail = asyncHandler(async (req, res) => {
  const { token, rating, comment, id } = req.body;
  const user = await userForToken(token);
  if (!user) throw new ApiError(404, 'This feedback link is not valid.');

  if (id) {
    const { rows } = await db.query(
      `UPDATE feedback SET rating = $3, comment = COALESCE($4, comment), updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND source = 'email'
       RETURNING id, rating, comment;`,
      [id, user.id, rating, comment || null]
    );
    if (!rows[0]) throw new ApiError(404, 'That feedback was not found.');
    return res.status(200).json({ ...rows[0], firstName: (user.name || '').split(/\s+/)[0] || null });
  }
  const { rows } = await db.query(
    `INSERT INTO feedback (user_id, rating, comment, source) VALUES ($1, $2, $3, 'email')
     RETURNING id, rating, comment;`,
    [user.id, rating, comment || null]
  );
  await db.query('UPDATE users SET feedback_prompt_dismissed_at = COALESCE(feedback_prompt_dismissed_at, NOW()) WHERE id = $1;', [user.id]);
  res.status(201).json({ ...rows[0], firstName: (user.name || '').split(/\s+/)[0] || null });
});

const simplePage = (title, message) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#222">
<h1 style="font-size:22px">${title}</h1><p style="line-height:1.5">${message}</p></body></html>`;

/**
 * GET or POST /api/feedback/unsubscribe?token=... - "don't ask me again" from
 * the email. POST is the one-click unsubscribe mail apps send.
 */
const unsubscribe = asyncHandler(async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const { rowCount } = TOKEN_PATTERN.test(token)
    ? await db.query('UPDATE users SET feedback_opt_out = TRUE WHERE feedback_token = $1;', [token])
    : { rowCount: 0 };
  if (req.method === 'POST') return res.status(rowCount ? 200 : 404).end();
  res.status(rowCount ? 200 : 404).type('html').send(rowCount
    ? simplePage("We won't ask again", "You won't get any more feedback emails from Shortlist. Thanks for trying it.")
    : simplePage('Link not recognised', 'This link is invalid or the account was deleted.'));
});

/** POST /api/internal/feedback-reminders/run - the hourly GitHub Action. */
const runReminders = asyncHandler(async (req, res) => {
  assertCronSecret(req);
  const summary = await runFeedbackReminders(publicUrls(req));
  res.status(200).json(summary);
});

module.exports = { getStatus, submit, dismissPrompt, submitFromEmail, unsubscribe, runReminders, PROMPT_AFTER_AI_ACTIONS };
