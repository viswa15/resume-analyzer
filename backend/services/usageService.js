// backend/services/usageService.js
// Records each AI action and enforces a per-user daily allowance, so one busy
// user can't use up the free-tier AI quota that every user shares.
const db = require('../db');
const logger = require('../utils/logger');

const DAILY_AI_LIMIT = Number(process.env.DAILY_AI_LIMIT) || 20;
// Voice chat (transcribing a question, reading an answer aloud) has its own
// allowance: it spends ElevenLabs credits, not Gemini quota, and one spoken
// question costs two voice actions on top of the chat action.
const DAILY_VOICE_LIMIT = Number(process.env.DAILY_VOICE_LIMIT) || 30;
const VOICE_FEATURE_PREFIX = 'voice';
const limitFor = (pool) => (pool === 'voice' ? DAILY_VOICE_LIMIT : DAILY_AI_LIMIT);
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

// pool 'ai' counts every AI action except voice ones; pool 'voice' counts only voice.
const usedToday = async (userId, pool = 'ai') => {
  const featureFilter = pool === 'voice' ? 'feature LIKE $2' : 'feature NOT LIKE $2';
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS used FROM usage_events
     WHERE user_id = $1 AND ok AND ${featureFilter} AND created_at >= date_trunc('day', NOW(), 'UTC');`,
    [userId, `${VOICE_FEATURE_PREFIX}%`]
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

const recordEvent = ({ userId, feature, ok, status, durationMs, error }) =>
  db
    .query(
      'INSERT INTO usage_events (user_id, feature, ok, status, duration_ms, error) VALUES ($1, $2, $3, $4, $5, $6);',
      [userId ?? null, feature, ok, status ?? null, durationMs ?? null, error ? String(error).slice(0, 300) : null]
    )
    .catch((err) => logger.error(`Could not record usage event: ${err.message}`, { feature }));

module.exports = { DAILY_AI_LIMIT, DAILY_VOICE_LIMIT, limitFor, isTrackingOn, isAdminEmail, nextResetAt, usedToday, getUsage, recordEvent };
