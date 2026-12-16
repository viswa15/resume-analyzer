// backend/services/aiCallLog.js
// Records every call to an AI model (one row per attempt, retries and
// fallbacks included) for the admin page. Fire and forget: a failed insert is
// logged and never affects the user's request.
const logger = require('../utils/logger');

// Same switch as usageService.isTrackingOn, read directly so this file doesn't
// load the database through usageService.
const isTrackingOn = () => process.env.USAGE_TRACKING !== 'off';

const KEEP_DAYS = 30;
// Prune old rows on roughly one insert in 200, so no separate job is needed.
const PRUNE_CHANCE = 0.005;

// Required lazily so unit tests of the AI client never load the database pool.
const db = () => require('../db');

const prune = () =>
  Promise.all([
    db().query(`DELETE FROM ai_model_calls WHERE created_at < NOW() - INTERVAL '${KEEP_DAYS} days';`),
    db().query(`UPDATE usage_events SET error = NULL WHERE error IS NOT NULL AND created_at < NOW() - INTERVAL '${KEEP_DAYS} days';`),
  ]).catch((err) => logger.error(`Could not prune AI call log: ${err.message}`));

/**
 * @param {{ model: string, label?: string, outcome: 'ok'|'error'|'timeout', status?: number, position?: number, durationMs?: number }} call
 */
const recordModelCall = ({ model, label, outcome, status, position, durationMs }) => {
  if (!isTrackingOn()) return;
  db()
    .query(
      'INSERT INTO ai_model_calls (model, label, outcome, status, chain_position, duration_ms) VALUES ($1, $2, $3, $4, $5, $6);',
      [String(model).slice(0, 100), label ? String(label).slice(0, 40) : null, outcome, status ?? null, position ?? 0, durationMs ?? null]
    )
    .catch((err) => logger.error(`Could not record AI model call: ${err.message}`, { model }));
  if (Math.random() < PRUNE_CHANCE) prune();
};

module.exports = { recordModelCall, KEEP_DAYS };
