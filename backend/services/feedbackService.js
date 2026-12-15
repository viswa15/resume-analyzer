// backend/services/feedbackService.js
// The one-time feedback reminder email. An hourly GitHub Action calls
// POST /api/internal/feedback-reminders/run; each run emails users who signed
// up at least an hour ago, haven't given feedback, haven't opted out and
// haven't had the email before. Nobody gets it twice.
const crypto = require('crypto');
const db = require('../db');
const logger = require('../utils/logger');
const { sendEmail, isEmailConfigured } = require('./emailService');
const { isAdminEmail } = require('./usageService');

// Only accounts created in this window are emailed, so turning the feature on
// doesn't mail every old account at once.
const REMINDER_DELAY = '1 hour';
const REMINDER_WINDOW = '14 days';
const MAX_PER_RUN = Number(process.env.FEEDBACK_REMINDERS_MAX_PER_RUN) || 50;

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const newToken = () => crypto.randomBytes(24).toString('hex');

/** The reminder email: five one-tap star links, plus "don't ask again". */
const buildReminderEmail = ({ name, token, appUrl, apiBaseUrl }) => {
  const firstName = (name || '').trim().split(/\s+/)[0] || 'there';
  const rateUrl = (rating) => `${appUrl}/feedback?token=${token}&rating=${rating}`;
  const unsubscribeUrl = `${apiBaseUrl}/api/feedback/unsubscribe?token=${token}`;
  const stars = [1, 2, 3, 4, 5]
    .map(
      (rating) =>
        `<a href="${rateUrl(rating)}" style="display:inline-block;margin:0 4px;padding:10px 14px;border:1px solid #ddd;border-radius:8px;color:#d9534f;font-size:18px;text-decoration:none" aria-label="${rating} out of 5">${'★'.repeat(rating)}</a>`
    )
    .join('');

  const subject = 'How is Shortlist working for you?';
  const text = [
    `Hi ${firstName},`,
    '',
    "You tried Shortlist a little while ago. How did it go? One tap is enough, and a sentence about what to improve helps a lot.",
    '',
    ...[1, 2, 3, 4, 5].map((rating) => `${rating} star${rating > 1 ? 's' : ''}: ${rateUrl(rating)}`),
    '',
    "This is the only time we'll ask by email.",
    `Don't ask me again: ${unsubscribeUrl}`,
  ].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#222;line-height:1.5">
<p>Hi ${escapeHtml(firstName)},</p>
<p>You tried Shortlist a little while ago. How did it go? One tap is enough, and a sentence about what to improve helps a lot.</p>
<p style="margin:24px 0;text-align:center">${stars}</p>
<p style="color:#666;font-size:13px">1 star = not useful, 5 stars = very useful. This is the only time we'll ask by email.
<a href="${unsubscribeUrl}" style="color:#666">Don't ask me again</a>.</p>
</div>`;
  return { subject, text, html, unsubscribeUrl };
};

/**
 * Sends due reminder emails. Each user is claimed (feedback_email_sent_at set)
 * before sending, so overlapping runs can't email anyone twice; a failed send
 * releases the claim so the next run retries.
 */
const runFeedbackReminders = async ({ appUrl, apiBaseUrl }) => {
  if (!isEmailConfigured()) return { emailConfigured: false, due: 0, sent: 0, failed: 0 };

  const { rows: due } = await db.query(
    `SELECT u.id, u.email, u.name FROM users u
     WHERE u.created_at <= NOW() - INTERVAL '${REMINDER_DELAY}'
       AND u.created_at >= NOW() - INTERVAL '${REMINDER_WINDOW}'
       AND u.feedback_email_sent_at IS NULL
       AND NOT u.feedback_opt_out
       AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.user_id = u.id)
     ORDER BY u.created_at
     LIMIT $1;`,
    [MAX_PER_RUN]
  );

  let sent = 0;
  let failed = 0;
  for (const user of due) {
    // The site owner doesn't need to be asked.
    if (isAdminEmail(user.email)) continue;
    const { rows: claimed } = await db.query(
      `UPDATE users SET feedback_email_sent_at = NOW(), feedback_token = COALESCE(feedback_token, $2)
       WHERE id = $1 AND feedback_email_sent_at IS NULL
       RETURNING feedback_token;`,
      [user.id, newToken()]
    );
    if (!claimed[0]) continue;
    const email = buildReminderEmail({ name: user.name, token: claimed[0].feedback_token, appUrl, apiBaseUrl });
    const ok = await sendEmail({ to: user.email, ...email, from: process.env.AUTH_FROM_EMAIL || process.env.ALERTS_FROM_EMAIL });
    if (ok) {
      sent += 1;
    } else {
      failed += 1;
      await db.query('UPDATE users SET feedback_email_sent_at = NULL WHERE id = $1;', [user.id]);
    }
  }
  logger.info(`Feedback reminders: ${sent} sent, ${failed} failed, ${due.length} due`);
  return { emailConfigured: true, due: due.length, sent, failed };
};

module.exports = { buildReminderEmail, runFeedbackReminders, newToken, REMINDER_DELAY };
