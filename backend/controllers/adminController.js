// backend/controllers/adminController.js
// Numbers for the owner's admin page. Only reachable by ADMIN_EMAILS accounts.
const db = require('../db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { DAILY_AI_LIMIT, DAILY_VOICE_LIMIT, isAdminEmail } = require('../services/usageService');
const voice = require('../services/voiceService');
const { modelStatus } = require('../utils/geminiClient');

const DAYS = 30;
const TODAY = `date_trunc('day', NOW(), 'UTC')`;
const IN_WINDOW = `created_at >= NOW() - INTERVAL '${DAYS} days'`;
// Voice features (voiceTranscribe, voiceSpeak, voiceAgent) have their own allowance.
const IS_VOICE = `feature LIKE 'voice%'`;
// 429 here means "refused by the daily allowance", counted separately from failures.
const FAILED = `NOT ok AND COALESCE(status, 0) <> 429`;

// One row per day for the last DAYS days (UTC), so days with no activity show as 0.
const perDay = (sql) => `
  WITH days AS (
    SELECT generate_series(${TODAY} - INTERVAL '${DAYS - 1} days', ${TODAY}, INTERVAL '1 day') AS day
  )
  SELECT to_char(days.day, 'YYYY-MM-DD') AS day, ${sql}
  FROM days ORDER BY days.day;`;
const eventsOnDay = (where) =>
  `(SELECT COUNT(*)::int FROM usage_events e WHERE ${where} AND e.created_at >= days.day AND e.created_at < days.day + INTERVAL '1 day')`;

/** Configured models first (in fallback order), with their 30-day numbers; then models no longer configured. */
const mergeModels = (rows) => {
  const byName = new Map(rows.map((row) => [row.model, row]));
  const empty = { callsToday: 0, okToday: 0, failedToday: 0, rateLimitedToday: 0, calls30d: 0, ok30d: 0, failed30d: 0, timeouts30d: 0, backupAnswers30d: 0, avgMs: null, lastCallAt: null };
  const configured = modelStatus().map((status) => {
    const { model, ...numbers } = byName.get(status.name) || {};
    byName.delete(status.name);
    return { ...status, configured: true, ...empty, ...numbers };
  });
  const retired = [...byName.values()].map(({ model, ...numbers }) => ({
    name: model,
    provider: model.startsWith('groq:') ? 'groq' : 'gemini',
    position: null,
    rpmLimit: null,
    usedThisMinute: 0,
    dailyQuotaExhaustedUntil: null,
    overloadedUntil: null,
    configured: false,
    ...empty,
    ...numbers,
  }));
  return [...configured, ...retired];
};

const stats = asyncHandler(async (req, res) => {
  const [totals, signups, uploads, ai, voicePerDay, features, users, feedbackSummary, feedbackRecent, failures, models, fallback, voiceFeatures] =
    await Promise.all([
      db.query(`SELECT
          (SELECT COUNT(*)::int FROM users) AS users,
          (SELECT COUNT(*)::int FROM resumes) AS resumes,
          (SELECT COUNT(*)::int FROM applications) AS applications,
          (SELECT COUNT(*)::int FROM saved_searches) AS "savedSearches",
          (SELECT COUNT(*)::int FROM chat_messages) AS "chatMessages",
          (SELECT COUNT(*)::int FROM usage_events WHERE ok AND NOT ${IS_VOICE} AND created_at >= ${TODAY}) AS "aiActionsToday",
          (SELECT COUNT(*)::int FROM usage_events WHERE ok AND ${IS_VOICE} AND created_at >= ${TODAY}) AS "voiceActionsToday",
          (SELECT COUNT(*)::int FROM usage_events WHERE ${FAILED} AND created_at >= ${TODAY}) AS "failuresToday",
          (SELECT COUNT(DISTINCT user_id)::int FROM usage_events WHERE created_at >= NOW() - INTERVAL '7 days') AS "activeUsers7d";`),
      db.query(perDay(`(SELECT COUNT(*)::int FROM users u WHERE u.created_at >= days.day AND u.created_at < days.day + INTERVAL '1 day') AS count`)),
      db.query(perDay(`(SELECT COUNT(*)::int FROM resumes r WHERE r.uploaded_at >= days.day AND r.uploaded_at < days.day + INTERVAL '1 day') AS count`)),
      db.query(perDay(`
        ${eventsOnDay(`e.ok AND NOT e.${IS_VOICE}`)} AS ok,
        ${eventsOnDay(`NOT e.ok AND COALESCE(e.status, 0) <> 429`)} AS failed,
        ${eventsOnDay('e.status = 429')} AS "limitHits"`)),
      db.query(perDay(`${eventsOnDay(`e.ok AND e.${IS_VOICE}`)} AS count`)),
      db.query(`SELECT feature,
          COUNT(*) FILTER (WHERE ok)::int AS ok,
          COUNT(*) FILTER (WHERE ${FAILED})::int AS failed,
          COUNT(*) FILTER (WHERE status = 429)::int AS "limitHits",
          ROUND(AVG(duration_ms) FILTER (WHERE ok))::int AS "avgMs"
        FROM usage_events WHERE ${IN_WINDOW}
        GROUP BY feature ORDER BY COUNT(*) DESC;`),
      db.query(`SELECT u.id, u.email, u.name, u.created_at AS "createdAt",
          (u.password_hash IS NOT NULL) AS "hasPassword", (u.google_sub IS NOT NULL) AS "hasGoogle",
          (SELECT COUNT(*)::int FROM resumes r WHERE r.user_id = u.id) AS resumes,
          (SELECT COUNT(*)::int FROM applications a WHERE a.user_id = u.id) AS applications,
          (SELECT COUNT(*)::int FROM usage_events e WHERE e.user_id = u.id AND e.ok AND NOT e.${IS_VOICE} AND e.created_at >= ${TODAY}) AS "aiToday",
          (SELECT COUNT(*)::int FROM usage_events e WHERE e.user_id = u.id AND e.ok AND e.${IS_VOICE} AND e.created_at >= ${TODAY}) AS "voiceToday",
          (SELECT COUNT(*)::int FROM usage_events e WHERE e.user_id = u.id AND NOT e.ok AND COALESCE(e.status, 0) <> 429 AND e.created_at >= NOW() - INTERVAL '${DAYS} days') AS "failures30d",
          GREATEST(
            (SELECT MAX(r.uploaded_at) FROM resumes r WHERE r.user_id = u.id),
            (SELECT MAX(e.created_at) FROM usage_events e WHERE e.user_id = u.id)
          ) AS "lastActiveAt"
        FROM users u ORDER BY u.created_at DESC;`),
      db.query(`SELECT COUNT(*)::int AS count,
          ROUND(AVG(rating)::numeric, 2)::float AS average,
          COUNT(*) FILTER (WHERE rating = 1)::int AS "r1", COUNT(*) FILTER (WHERE rating = 2)::int AS "r2",
          COUNT(*) FILTER (WHERE rating = 3)::int AS "r3", COUNT(*) FILTER (WHERE rating = 4)::int AS "r4",
          COUNT(*) FILTER (WHERE rating = 5)::int AS "r5",
          COUNT(*) FILTER (WHERE comment IS NOT NULL AND comment <> '')::int AS "withComment",
          (SELECT COUNT(*)::int FROM users WHERE feedback_email_sent_at IS NOT NULL) AS "emailsSent"
        FROM feedback;`),
      db.query(`SELECT f.id, f.rating, f.comment, f.page, f.source, f.created_at AS "createdAt",
          u.email, u.name
        FROM feedback f LEFT JOIN users u ON u.id = f.user_id
        ORDER BY f.created_at DESC LIMIT 100;`),
      db.query(`SELECT e.id, e.feature, e.status, e.error, e.duration_ms AS "durationMs", e.created_at AS "createdAt",
          e.user_id AS "userId", u.email, u.name
        FROM usage_events e LEFT JOIN users u ON u.id = e.user_id
        WHERE NOT e.ok AND COALESCE(e.status, 0) <> 429 AND e.created_at >= NOW() - INTERVAL '${DAYS} days'
        ORDER BY e.created_at DESC LIMIT 50;`),
      db.query(`SELECT model,
          COUNT(*) FILTER (WHERE created_at >= ${TODAY})::int AS "callsToday",
          COUNT(*) FILTER (WHERE created_at >= ${TODAY} AND outcome = 'ok')::int AS "okToday",
          COUNT(*) FILTER (WHERE created_at >= ${TODAY} AND outcome <> 'ok')::int AS "failedToday",
          COUNT(*) FILTER (WHERE created_at >= ${TODAY} AND status = 429)::int AS "rateLimitedToday",
          COUNT(*)::int AS "calls30d",
          COUNT(*) FILTER (WHERE outcome = 'ok')::int AS "ok30d",
          COUNT(*) FILTER (WHERE outcome <> 'ok')::int AS "failed30d",
          COUNT(*) FILTER (WHERE outcome = 'timeout')::int AS "timeouts30d",
          COUNT(*) FILTER (WHERE outcome = 'ok' AND chain_position > 0)::int AS "backupAnswers30d",
          ROUND(AVG(duration_ms) FILTER (WHERE outcome = 'ok'))::int AS "avgMs",
          MAX(created_at) AS "lastCallAt"
        FROM ai_model_calls WHERE ${IN_WINDOW}
        GROUP BY model;`),
      db.query(`SELECT
          COUNT(*) FILTER (WHERE outcome = 'ok' AND created_at >= ${TODAY})::int AS "answeredToday",
          COUNT(*) FILTER (WHERE outcome = 'ok' AND chain_position > 0 AND created_at >= ${TODAY})::int AS "byBackupToday",
          COUNT(*) FILTER (WHERE outcome = 'ok' AND model LIKE 'groq:%' AND created_at >= ${TODAY})::int AS "byGroqToday",
          COUNT(*) FILTER (WHERE outcome = 'ok')::int AS "answered30d",
          COUNT(*) FILTER (WHERE outcome = 'ok' AND chain_position > 0)::int AS "byBackup30d",
          COUNT(*) FILTER (WHERE outcome = 'ok' AND model LIKE 'groq:%')::int AS "byGroq30d"
        FROM ai_model_calls WHERE ${IN_WINDOW};`),
      db.query(`SELECT feature,
          COUNT(*) FILTER (WHERE ok AND created_at >= ${TODAY})::int AS "okToday",
          COUNT(*) FILTER (WHERE ok)::int AS "ok30d",
          COUNT(*) FILTER (WHERE ${FAILED})::int AS "failed30d",
          COUNT(*) FILTER (WHERE status = 429)::int AS "limitHits30d"
        FROM usage_events WHERE ${IS_VOICE} AND ${IN_WINDOW}
        GROUP BY feature ORDER BY feature;`),
    ]);
  const summary = feedbackSummary.rows[0] || {};
  const fallbackRow = fallback.rows[0] || {};

  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    generatedAt: new Date().toISOString(),
    days: DAYS,
    dailyAiLimit: DAILY_AI_LIMIT,
    dailyVoiceLimit: DAILY_VOICE_LIMIT,
    totals: totals.rows[0],
    signupsPerDay: signups.rows,
    uploadsPerDay: uploads.rows,
    aiPerDay: ai.rows,
    voicePerDay: voicePerDay.rows,
    features: features.rows,
    users: users.rows.map((row) => ({ ...row, isAdmin: isAdminEmail(row.email) })),
    failures: failures.rows,
    models: mergeModels(models.rows),
    fallback: {
      answeredToday: fallbackRow.answeredToday ?? 0,
      byBackupToday: fallbackRow.byBackupToday ?? 0,
      byGroqToday: fallbackRow.byGroqToday ?? 0,
      answered30d: fallbackRow.answered30d ?? 0,
      byBackup30d: fallbackRow.byBackup30d ?? 0,
      byGroq30d: fallbackRow.byGroq30d ?? 0,
    },
    voice: {
      enabled: voice.isConfigured(),
      navigatorEnabled: voice.isAgentConfigured(),
      features: voiceFeatures.rows,
    },
    feedback: {
      count: summary.count ?? 0,
      average: summary.average ?? null,
      distribution: [summary.r1, summary.r2, summary.r3, summary.r4, summary.r5].map((n) => n ?? 0),
      withComment: summary.withComment ?? 0,
      emailsSent: summary.emailsSent ?? 0,
      recent: feedbackRecent.rows,
    },
  });
});

/** Everything about one account: what they uploaded, what they used, what failed, what they said. */
const userDetail = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'Invalid user id.');

  const { rows: found } = await db.query(
    `SELECT u.id, u.email, u.name, u.created_at AS "createdAt",
        (u.password_hash IS NOT NULL) AS "hasPassword", (u.google_sub IS NOT NULL) AS "hasGoogle",
        u.feedback_email_sent_at AS "feedbackEmailSentAt", u.feedback_opt_out AS "feedbackOptOut"
     FROM users u WHERE u.id = $1;`,
    [id]
  );
  if (!found[0]) throw new ApiError(404, 'No account with that id.');

  const [resumes, applications, searches, features, today, activity, feedback] = await Promise.all([
    db.query(
      `SELECT r.id, r.file_name AS "fileName", r.name, r.uploaded_at AS "uploadedAt",
          (SELECT COUNT(*)::int FROM chat_messages c WHERE c.resume_id = r.id) AS "chatMessages",
          (SELECT COUNT(*)::int FROM match_history m WHERE m.resume_id = r.id) AS "jdMatches"
       FROM resumes r WHERE r.user_id = $1 ORDER BY r.uploaded_at DESC;`,
      [id]
    ),
    db.query('SELECT status, COUNT(*)::int AS count FROM applications WHERE user_id = $1 GROUP BY status ORDER BY count DESC;', [id]),
    db.query('SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE alerts_enabled)::int AS "withAlerts" FROM saved_searches WHERE user_id = $1;', [id]),
    db.query(
      `SELECT feature,
          COUNT(*) FILTER (WHERE ok)::int AS ok,
          COUNT(*) FILTER (WHERE ${FAILED})::int AS failed,
          COUNT(*) FILTER (WHERE status = 429)::int AS "limitHits",
          MAX(created_at) AS "lastUsedAt"
       FROM usage_events WHERE user_id = $1
       GROUP BY feature ORDER BY COUNT(*) DESC;`,
      [id]
    ),
    db.query(
      `SELECT COUNT(*) FILTER (WHERE NOT ${IS_VOICE})::int AS "aiToday", COUNT(*) FILTER (WHERE ${IS_VOICE})::int AS "voiceToday"
       FROM usage_events WHERE user_id = $1 AND ok AND created_at >= ${TODAY};`,
      [id]
    ),
    db.query(
      `SELECT id, feature, ok, status, error, duration_ms AS "durationMs", created_at AS "createdAt"
       FROM usage_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50;`,
      [id]
    ),
    db.query(
      'SELECT id, rating, comment, page, source, created_at AS "createdAt" FROM feedback WHERE user_id = $1 ORDER BY created_at DESC;',
      [id]
    ),
  ]);

  const user = found[0];
  const latest = [activity.rows[0]?.createdAt, resumes.rows[0]?.uploadedAt].filter(Boolean).map((d) => new Date(d).getTime());
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    user: { ...user, isAdmin: isAdminEmail(user.email), lastActiveAt: latest.length ? new Date(Math.max(...latest)).toISOString() : null },
    usage: {
      aiToday: today.rows[0]?.aiToday ?? 0,
      voiceToday: today.rows[0]?.voiceToday ?? 0,
      dailyAiLimit: DAILY_AI_LIMIT,
      dailyVoiceLimit: DAILY_VOICE_LIMIT,
    },
    resumes: resumes.rows,
    applications: applications.rows,
    savedSearches: { total: searches.rows[0]?.total ?? 0, withAlerts: searches.rows[0]?.withAlerts ?? 0 },
    features: features.rows,
    activity: activity.rows,
    feedback: feedback.rows,
  });
});

module.exports = { stats, userDetail };
