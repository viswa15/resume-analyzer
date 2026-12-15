// backend/controllers/adminController.js
// Numbers for the owner's admin page. Only reachable by ADMIN_EMAILS accounts.
const db = require('../db');
const asyncHandler = require('../utils/asyncHandler');
const { DAILY_AI_LIMIT } = require('../services/usageService');

const DAYS = 30;

// One row per day for the last DAYS days (UTC), so days with no activity show as 0.
const perDay = (sql) => `
  WITH days AS (
    SELECT generate_series(date_trunc('day', NOW(), 'UTC') - INTERVAL '${DAYS - 1} days', date_trunc('day', NOW(), 'UTC'), INTERVAL '1 day') AS day
  )
  SELECT to_char(days.day, 'YYYY-MM-DD') AS day, ${sql}
  FROM days ORDER BY days.day;`;

const stats = asyncHandler(async (req, res) => {
  const [totals, signups, uploads, ai, features, users, feedbackSummary, feedbackRecent] = await Promise.all([
    db.query(`SELECT
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM resumes) AS resumes,
        (SELECT COUNT(*)::int FROM applications) AS applications,
        (SELECT COUNT(*)::int FROM saved_searches) AS "savedSearches",
        (SELECT COUNT(*)::int FROM chat_messages) AS "chatMessages",
        (SELECT COUNT(*)::int FROM usage_events WHERE ok AND created_at >= date_trunc('day', NOW(), 'UTC')) AS "aiActionsToday",
        (SELECT COUNT(DISTINCT user_id)::int FROM usage_events WHERE created_at >= NOW() - INTERVAL '7 days') AS "activeUsers7d";`),
    db.query(perDay(`(SELECT COUNT(*)::int FROM users u WHERE u.created_at >= days.day AND u.created_at < days.day + INTERVAL '1 day') AS count`)),
    db.query(perDay(`(SELECT COUNT(*)::int FROM resumes r WHERE r.uploaded_at >= days.day AND r.uploaded_at < days.day + INTERVAL '1 day') AS count`)),
    db.query(perDay(`
      (SELECT COUNT(*)::int FROM usage_events e WHERE e.ok AND e.created_at >= days.day AND e.created_at < days.day + INTERVAL '1 day') AS ok,
      (SELECT COUNT(*)::int FROM usage_events e WHERE NOT e.ok AND e.status <> 429 AND e.created_at >= days.day AND e.created_at < days.day + INTERVAL '1 day') AS failed,
      (SELECT COUNT(*)::int FROM usage_events e WHERE e.status = 429 AND e.created_at >= days.day AND e.created_at < days.day + INTERVAL '1 day') AS "limitHits"`)),
    db.query(`SELECT feature,
        COUNT(*) FILTER (WHERE ok)::int AS ok,
        COUNT(*) FILTER (WHERE NOT ok AND status <> 429)::int AS failed,
        COUNT(*) FILTER (WHERE status = 429)::int AS "limitHits",
        ROUND(AVG(duration_ms) FILTER (WHERE ok))::int AS "avgMs"
      FROM usage_events WHERE created_at >= NOW() - INTERVAL '${DAYS} days'
      GROUP BY feature ORDER BY COUNT(*) DESC;`),
    db.query(`SELECT u.id, u.email, u.name, u.created_at AS "createdAt",
        (u.password_hash IS NOT NULL) AS "hasPassword", (u.google_sub IS NOT NULL) AS "hasGoogle",
        (SELECT COUNT(*)::int FROM resumes r WHERE r.user_id = u.id) AS resumes,
        (SELECT COUNT(*)::int FROM applications a WHERE a.user_id = u.id) AS applications,
        (SELECT COUNT(*)::int FROM usage_events e WHERE e.user_id = u.id AND e.ok AND e.created_at >= date_trunc('day', NOW(), 'UTC')) AS "aiToday",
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
  ]);
  const summary = feedbackSummary.rows[0] || {};

  res.status(200).json({
    days: DAYS,
    dailyAiLimit: DAILY_AI_LIMIT,
    totals: totals.rows[0],
    signupsPerDay: signups.rows,
    uploadsPerDay: uploads.rows,
    aiPerDay: ai.rows,
    features: features.rows,
    users: users.rows,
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

module.exports = { stats };
