// backend/controllers/savedSearchController.js
const crypto = require('crypto');
const db = require('../db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { fetchCurrentJobIds, runJobAlerts, searchParams } = require('../services/jobAlertService');
const { isEmailConfigured } = require('../services/emailService');

const MAX_SAVED_SEARCHES = 5;

// Never send the seen-id list or the unsubscribe token to the browser.
const PUBLIC_COLUMNS = `id, name, what, location, max_days_old, salary_min, salary_max, employment_type,
  alerts_enabled, new_jobs, new_count, last_checked_at, last_emailed_at, created_at`;

const defaultName = ({ what, location }) => (location ? `${what} in ${location}` : what).slice(0, 120);

/** GET /api/saved-searches */
const listSavedSearches = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_COLUMNS} FROM saved_searches WHERE user_id = $1 ORDER BY created_at DESC;`,
    [req.user.id]
  );
  res.status(200).json({ data: rows, limit: MAX_SAVED_SEARCHES, emailEnabled: isEmailConfigured() });
});

/** POST /api/saved-searches */
const createSavedSearch = asyncHandler(async (req, res) => {
  const body = req.body;
  const { rows: [{ count }] } = await db.query(
    'SELECT COUNT(*)::int AS count FROM saved_searches WHERE user_id = $1;',
    [req.user.id]
  );
  if (count >= MAX_SAVED_SEARCHES) {
    throw new ApiError(409, `You can save up to ${MAX_SAVED_SEARCHES} searches. Delete one to add another.`);
  }

  const row = {
    what: body.what,
    location: body.location,
    max_days_old: body.maxDaysOld ?? null,
    salary_min: body.salaryMin ?? null,
    salary_max: body.salaryMax ?? null,
    employment_type: body.employmentType ?? null,
  };
  // Today's results count as seen, so the first alert only has postings that appear later.
  const seenIds = await fetchCurrentJobIds(searchParams(row));

  const { rows } = await db.query(
    `INSERT INTO saved_searches (user_id, name, what, location, max_days_old, salary_min, salary_max,
       employment_type, alerts_enabled, seen_job_ids, unsubscribe_token, last_checked_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING ${PUBLIC_COLUMNS};`,
    [
      req.user.id, body.name || defaultName(body), row.what, row.location, row.max_days_old,
      row.salary_min, row.salary_max, row.employment_type, body.alertsEnabled ?? true,
      JSON.stringify(seenIds || []), crypto.randomBytes(24).toString('hex'),
      seenIds ? new Date() : null,
    ]
  );
  res.status(201).json(rows[0]);
});

/** PATCH /api/saved-searches/:id - rename, or turn alerts on/off. */
const updateSavedSearch = asyncHandler(async (req, res) => {
  const { name, alertsEnabled } = req.body;
  const { rows } = await db.query(
    `UPDATE saved_searches
     SET name = COALESCE($3, name), alerts_enabled = COALESCE($4, alerts_enabled)
     WHERE id = $1 AND user_id = $2
     RETURNING ${PUBLIC_COLUMNS};`,
    [req.params.id, req.user.id, name ?? null, alertsEnabled ?? null]
  );
  if (!rows[0]) throw new ApiError(404, 'Saved search not found.');
  res.status(200).json(rows[0]);
});

/** POST /api/saved-searches/:id/seen - clears the "new" badge once the user has looked. */
const markSavedSearchSeen = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `UPDATE saved_searches SET new_jobs = '[]'::jsonb, new_count = 0
     WHERE id = $1 AND user_id = $2
     RETURNING ${PUBLIC_COLUMNS};`,
    [req.params.id, req.user.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Saved search not found.');
  res.status(200).json(rows[0]);
});

/** DELETE /api/saved-searches/:id */
const deleteSavedSearch = asyncHandler(async (req, res) => {
  const { rowCount } = await db.query(
    'DELETE FROM saved_searches WHERE id = $1 AND user_id = $2;',
    [req.params.id, req.user.id]
  );
  if (!rowCount) throw new ApiError(404, 'Saved search not found.');
  res.status(204).end();
});

const unsubscribePage = (title, message) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#222">
<h1 style="font-size:22px">${title}</h1><p style="line-height:1.5">${message}</p></body></html>`;

/**
 * GET or POST /api/saved-searches/unsubscribe?token=... (no sign-in: the link comes from an email).
 * POST is the one-click unsubscribe that mail apps send for the List-Unsubscribe header.
 */
const unsubscribe = asyncHandler(async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const { rows } = /^[a-f0-9]{48}$/.test(token)
    ? await db.query(
      'UPDATE saved_searches SET alerts_enabled = FALSE WHERE unsubscribe_token = $1 RETURNING name;',
      [token]
    )
    : { rows: [] };

  if (req.method === 'POST') return res.status(rows[0] ? 200 : 404).end();
  res.status(rows[0] ? 200 : 404).type('html').send(rows[0]
    ? unsubscribePage('Alerts turned off', 'You won\'t get more emails for this saved search. You can turn alerts back on from the Jobs page.')
    : unsubscribePage('Link not recognised', 'This unsubscribe link is invalid, or the saved search was deleted.'));
});

const secretMatches = (provided, expected) => {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * POST /api/internal/job-alerts/run - called by the daily GitHub Action with
 * "Authorization: Bearer <CRON_SECRET>".
 */
const runAlerts = asyncHandler(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  // Without a configured secret the endpoint doesn't exist, rather than being open.
  if (!secret) throw new ApiError(404, 'Not found.');
  const provided = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!secretMatches(provided, secret)) throw new ApiError(401, 'Unauthorized.');

  const apiBaseUrl = (process.env.API_PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const appUrl = `${(process.env.APP_URL || (process.env.CORS_ORIGIN || '').split(',')[0] || apiBaseUrl).trim().replace(/\/$/, '')}/jobs`;
  const summary = await runJobAlerts({ apiBaseUrl, appUrl });
  res.status(200).json(summary);
});

module.exports = {
  listSavedSearches,
  createSavedSearch,
  updateSavedSearch,
  markSavedSearchSeen,
  deleteSavedSearch,
  unsubscribe,
  runAlerts,
  MAX_SAVED_SEARCHES,
};
