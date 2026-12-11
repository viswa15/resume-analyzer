// backend/services/usageService.js
// Records each AI action and enforces a per-user daily allowance, so one busy
// user can't use up the free-tier AI quota that every user shares.
const db = require('../db');
const logger = require('../utils/logger');

const DAILY_AI_LIMIT = Number(process.env.DAILY_AI_LIMIT) || 20;
const isTrackingOn = () => process.env.USAGE_TRACKING !== 'off';

// Accounts listed in ADMIN_EMAILS (comma-separated) see the admin page and
// have no daily limit.
const adminEmails = () =>
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
const isAdminEmail = (email) => Boolean(email) && adminEmails().includes(String(email).toLowerCase());

// The allowance resets at midnight UTC (5:30 AM in India).
const nextResetAt = (now = new Date()) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

const usedToday = async (userId) => {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS used FROM usage_events
     WHERE user_id = $1 AND ok AND created_at >= date_trunc('day', NOW(), 'UTC');`,
    [userId]
  );
  return rows[0]?.used ?? 0;
};

/** The user's allowance for today; admins have no limit (limit: null). */
const getUsage = async (user) => {
  const used = isTrackingOn() ? await usedToday(user.id) : 0;
  const unlimited = isAdminEmail(user.email);
  return {
    used,
    limit: unlimited ? null : DAILY_AI_LIMIT,
    remaining: unlimited ? null : Math.max(0, DAILY_AI_LIMIT - used),
    resetsAt: nextResetAt(),
  };
};

const recordEvent = ({ userId, feature, ok, status, durationMs }) =>
  db
    .query(
      'INSERT INTO usage_events (user_id, feature, ok, status, duration_ms) VALUES ($1, $2, $3, $4, $5);',
      [userId ?? null, feature, ok, status ?? null, durationMs ?? null]
    )
    .catch((err) => logger.error(`Could not record usage event: ${err.message}`, { feature }));

module.exports = { DAILY_AI_LIMIT, isTrackingOn, isAdminEmail, nextResetAt, usedToday, getUsage, recordEvent };
