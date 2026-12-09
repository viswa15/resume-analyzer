// backend/services/jobAlertService.js
// Saved job searches and their daily alerts.
//
// A daily GitHub Action calls POST /api/internal/job-alerts/run (see .github/workflows/job-alerts.yml).
// Each due search is re-run against Adzuna; postings not seen before are stored for the app and
// emailed to the owner (one email per user, covering all their searches).

const db = require('../db');
const logger = require('../utils/logger');
const { searchJobs } = require('./adzunaService');
const { sendEmail, isEmailConfigured } = require('./emailService');

const MAX_SEEN_IDS = 500; // per search; older ids fall off once a search has seen this many postings
const MAX_STORED_NEW_JOBS = 20; // unseen matches kept for the app
const MAX_JOBS_PER_EMAIL_SECTION = 5;
const RECHECK_AFTER_HOURS = 20; // a little under a day, so GitHub's late-running schedules still count
// Adzuna's free plan allows about 25 calls a minute and a few hundred a day, shared with
// interactive searches, so a run is capped and spaced out.
const MAX_SEARCHES_PER_RUN = Number(process.env.JOB_ALERTS_MAX_PER_RUN) || 50;
const DELAY_BETWEEN_SEARCHES_MS = process.env.JOB_ALERTS_DELAY_MS !== undefined
  ? Number(process.env.JOB_ALERTS_DELAY_MS)
  : 2500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The filters of a saved_searches row, in the shape adzunaService.searchJobs takes. */
const searchParams = (row) => ({
  what: row.what,
  where: row.location || undefined,
  maxDaysOld: row.max_days_old || undefined,
  salaryMin: row.salary_min || undefined,
  salaryMax: row.salary_max || undefined,
  employmentType: row.employment_type || undefined,
});

/** The fields of a posting worth keeping for the app and the email. */
const summarizeJob = (job) => ({
  id: job.id,
  title: job.title,
  company: job.company,
  location: job.location,
  url: /^https?:\/\//i.test(job.url || '') ? job.url : null, // only real web links go into emails
  salaryMin: job.salaryMin,
  salaryMax: job.salaryMax,
  postedAt: job.postedAt,
});

/**
 * Runs a search now and returns every posting id it found, so a new saved search starts with
 * today's results marked as seen and only alerts on postings that appear later.
 * Returns null if the search fails; the first scheduled run then seeds it instead.
 */
const fetchCurrentJobIds = async (params) => {
  try {
    const jobs = await searchJobs(params);
    return jobs.map((job) => job.id);
  } catch (err) {
    logger.warn(`Could not seed a saved search; the first alert run will do it. ${err.message}`);
    return null;
  }
};

/**
 * Re-runs one saved search and records postings it hasn't seen before.
 * @returns {Promise<object[]>} The new postings (empty when the search is being seeded).
 */
const checkSavedSearch = async (row) => {
  const jobs = await searchJobs(searchParams(row));
  const seen = new Set(row.seen_job_ids || []);
  // Never checked (seeding failed at creation): treat today's results as already seen.
  const seeding = !row.last_checked_at;
  const fresh = seeding ? [] : jobs.filter((job) => !seen.has(job.id)).map(summarizeJob);

  const seenIds = [...jobs.map((job) => job.id), ...(row.seen_job_ids || [])];
  const nextSeen = [...new Set(seenIds)].slice(0, MAX_SEEN_IDS);
  const nextNewJobs = [...fresh, ...(row.new_jobs || [])].slice(0, MAX_STORED_NEW_JOBS);

  await db.query(
    `UPDATE saved_searches
     SET seen_job_ids = $2, new_jobs = $3, new_count = new_count + $4, last_checked_at = CURRENT_TIMESTAMP
     WHERE id = $1;`,
    [row.id, JSON.stringify(nextSeen), JSON.stringify(nextNewJobs), fresh.length]
  );
  return fresh;
};

const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const formatSalary = (job) => {
  if (job.salaryMin && job.salaryMax && job.salaryMin !== job.salaryMax) {
    return `${job.salaryMin.toLocaleString('en-US')}–${job.salaryMax.toLocaleString('en-US')}`;
  }
  const single = job.salaryMin || job.salaryMax;
  return single ? single.toLocaleString('en-US') : '';
};

/**
 * Builds one alert email covering every search of one user that found new postings.
 * @param {{ name?: string }} user
 * @param {Array<{ search: object, jobs: object[], unsubscribeUrl: string }>} sections
 * @param {string} appUrl - where "Open your saved searches" points.
 */
const buildAlertEmail = (user, sections, appUrl) => {
  const total = sections.reduce((sum, s) => sum + s.jobs.length, 0);
  const subject = sections.length === 1
    ? `${total} new ${total === 1 ? 'job' : 'jobs'} for "${sections[0].search.name}"`
    : `${total} new jobs across ${sections.length} saved searches`;
  const greeting = user.name ? `Hi ${user.name.split(' ')[0]},` : 'Hi,';

  const htmlSections = sections.map(({ search, jobs, unsubscribeUrl }) => {
    const shown = jobs.slice(0, MAX_JOBS_PER_EMAIL_SECTION);
    const more = jobs.length - shown.length;
    const items = shown.map((job) => {
      const salary = formatSalary(job);
      const meta = [job.company, job.location, salary].filter(Boolean).map(escapeHtml).join(' · ');
      const title = job.url
        ? `<a href="${escapeHtml(job.url)}" style="color:#b8892f;font-weight:600;text-decoration:none">${escapeHtml(job.title)}</a>`
        : `<strong>${escapeHtml(job.title)}</strong>`;
      return `<li style="margin:0 0 12px">${title}<br><span style="color:#666;font-size:13px">${meta}</span></li>`;
    }).join('');
    return `<h3 style="margin:24px 0 8px;font-size:16px">${escapeHtml(search.name)} <span style="color:#888;font-weight:normal">(${jobs.length} new)</span></h3>`
      + `<ul style="padding-left:18px;margin:0">${items}</ul>`
      + (more > 0 ? `<p style="margin:4px 0 0;font-size:13px"><a href="${escapeHtml(appUrl)}" style="color:#b8892f">See ${more} more in the app</a></p>` : '')
      + `<p style="margin:8px 0 0;font-size:12px;color:#999"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#999">Stop alerts for this search</a></p>`;
  }).join('');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;color:#222;line-height:1.5">`
    + `<p>${escapeHtml(greeting)}</p><p>New postings matched your saved job ${sections.length === 1 ? 'search' : 'searches'}:</p>`
    + htmlSections
    + `<p style="margin-top:28px"><a href="${escapeHtml(appUrl)}" style="color:#b8892f">Open your saved searches</a></p>`
    + `<p style="font-size:12px;color:#999">You get this because you turned on alerts for a saved search in DeepKlarity.</p></div>`;

  const text = [
    greeting,
    '',
    'New postings matched your saved job searches:',
    ...sections.flatMap(({ search, jobs, unsubscribeUrl }) => [
      '',
      `${search.name} (${jobs.length} new)`,
      ...jobs.slice(0, MAX_JOBS_PER_EMAIL_SECTION).map((job) => `- ${job.title} · ${job.company}${job.url ? `\n  ${job.url}` : ''}`),
      `Stop alerts for this search: ${unsubscribeUrl}`,
    ]),
    '',
    `Open your saved searches: ${appUrl}`,
  ].join('\n');

  return { subject, html, text };
};

/**
 * Checks every due saved search, stores new postings and emails each affected user once.
 * @param {{ apiBaseUrl: string, appUrl: string }} urls - for unsubscribe and "open the app" links.
 * @returns {Promise<{ checked: number, failed: number, newJobs: number, emailsSent: number, emailEnabled: boolean }>}
 */
const runJobAlerts = async ({ apiBaseUrl, appUrl }) => {
  const { rows: due } = await db.query(
    `SELECT s.*, u.email AS user_email, u.name AS user_name
     FROM saved_searches s
     JOIN users u ON u.id = s.user_id
     WHERE s.alerts_enabled
       AND (s.last_checked_at IS NULL OR s.last_checked_at < NOW() - ($1 || ' hours')::interval)
     ORDER BY s.last_checked_at NULLS FIRST
     LIMIT $2;`,
    [String(RECHECK_AFTER_HOURS), MAX_SEARCHES_PER_RUN]
  );

  const byUser = new Map(); // user id -> { user, sections }
  let failed = 0;
  let newJobs = 0;

  for (let i = 0; i < due.length; i += 1) {
    const row = due[i];
    if (i > 0 && DELAY_BETWEEN_SEARCHES_MS > 0) await sleep(DELAY_BETWEEN_SEARCHES_MS);
    try {
      const fresh = await checkSavedSearch(row);
      if (fresh.length === 0) continue;
      newJobs += fresh.length;
      if (!byUser.has(row.user_id)) {
        byUser.set(row.user_id, { user: { email: row.user_email, name: row.user_name }, sections: [] });
      }
      byUser.get(row.user_id).sections.push({
        search: row,
        jobs: fresh,
        unsubscribeUrl: `${apiBaseUrl}/api/saved-searches/unsubscribe?token=${row.unsubscribe_token}`,
      });
    } catch (err) {
      failed += 1;
      logger.error(`Job alert check failed for saved search ${row.id}: ${err.message}`);
    }
  }

  let emailsSent = 0;
  if (isEmailConfigured()) {
    for (const { user, sections } of byUser.values()) {
      const { subject, html, text } = buildAlertEmail(user, sections, appUrl);
      const sent = await sendEmail({ to: user.email, subject, html, text, unsubscribeUrl: sections[0].unsubscribeUrl });
      if (sent) {
        emailsSent += 1;
        await db.query(
          'UPDATE saved_searches SET last_emailed_at = CURRENT_TIMESTAMP WHERE id = ANY($1::int[]);',
          [sections.map((s) => s.search.id)]
        );
      }
    }
  }

  const summary = { checked: due.length - failed, failed, newJobs, emailsSent, emailEnabled: isEmailConfigured() };
  logger.info(`Job alerts run: ${JSON.stringify(summary)}`);
  return summary;
};

module.exports = {
  runJobAlerts,
  checkSavedSearch,
  fetchCurrentJobIds,
  buildAlertEmail,
  searchParams,
  MAX_SEEN_IDS,
  MAX_STORED_NEW_JOBS,
};
