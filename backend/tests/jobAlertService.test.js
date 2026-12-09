// backend/tests/jobAlertService.test.js
process.env.JOB_ALERTS_DELAY_MS = '0';
jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/adzunaService', () => ({ searchJobs: jest.fn() }));
jest.mock('../services/emailService', () => ({ sendEmail: jest.fn(), isEmailConfigured: jest.fn() }));

const db = require('../db');
const { searchJobs } = require('../services/adzunaService');
const { sendEmail, isEmailConfigured } = require('../services/emailService');
const { runJobAlerts, checkSavedSearch, buildAlertEmail, MAX_SEEN_IDS } = require('../services/jobAlertService');

const job = (id, extra = {}) => ({ id, title: `Role ${id}`, company: 'Acme', location: 'Pune', url: `https://jobs.example/${id}`, salaryMin: null, salaryMax: null, postedAt: null, description: 'long text', ...extra });
const savedRow = (extra = {}) => ({
  id: 1, user_id: 7, name: 'Backend in Pune', what: 'backend', location: 'Pune', max_days_old: null, salary_min: null,
  salary_max: null, employment_type: null, seen_job_ids: ['a'], new_jobs: [], last_checked_at: '2026-12-01T00:00:00Z',
  unsubscribe_token: 'f'.repeat(48), user_email: 'sam@example.test', user_name: 'Sam Rivera', ...extra,
});
const urls = { apiBaseUrl: 'https://api.example', appUrl: 'https://app.example/jobs' };

beforeEach(() => {
  db.query.mockReset();
  searchJobs.mockReset();
  sendEmail.mockReset();
  isEmailConfigured.mockReset();
});

describe('checkSavedSearch', () => {
  it('returns only postings it has not seen and records them', async () => {
    searchJobs.mockResolvedValue([job('a'), job('b'), job('c')]);
    db.query.mockResolvedValue({ rows: [] });

    const fresh = await checkSavedSearch(savedRow());

    expect(fresh.map((j) => j.id)).toEqual(['b', 'c']);
    expect(fresh[0]).not.toHaveProperty('description');
    expect(searchJobs).toHaveBeenCalledWith(expect.objectContaining({ what: 'backend', where: 'Pune' }));
    const [, [id, seen, newJobs, count]] = db.query.mock.calls[0];
    expect(id).toBe(1);
    expect(JSON.parse(seen)).toEqual(['a', 'b', 'c']);
    expect(JSON.parse(newJobs).map((j) => j.id)).toEqual(['b', 'c']);
    expect(count).toBe(2);
  });

  it('only seeds a search that was never checked, so the first run sends nothing', async () => {
    searchJobs.mockResolvedValue([job('a'), job('b')]);
    db.query.mockResolvedValue({ rows: [] });

    const fresh = await checkSavedSearch(savedRow({ last_checked_at: null, seen_job_ids: [] }));

    expect(fresh).toEqual([]);
    expect(JSON.parse(db.query.mock.calls[0][1][1])).toEqual(['a', 'b']);
  });

  it('caps the remembered ids', async () => {
    const old = Array.from({ length: MAX_SEEN_IDS }, (_, i) => `old-${i}`);
    searchJobs.mockResolvedValue([job('new')]);
    db.query.mockResolvedValue({ rows: [] });

    await checkSavedSearch(savedRow({ seen_job_ids: old }));

    const seen = JSON.parse(db.query.mock.calls[0][1][1]);
    expect(seen).toHaveLength(MAX_SEEN_IDS);
    expect(seen[0]).toBe('new');
  });

  it('drops links that are not http(s)', async () => {
    searchJobs.mockResolvedValue([job('b', { url: 'javascript:alert(1)' })]);
    db.query.mockResolvedValue({ rows: [] });

    const [fresh] = await checkSavedSearch(savedRow());

    expect(fresh.url).toBeNull();
  });
});

describe('runJobAlerts', () => {
  it('emails each user once, covering all their searches with new postings', async () => {
    isEmailConfigured.mockReturnValue(true);
    sendEmail.mockResolvedValue(true);
    db.query
      .mockResolvedValueOnce({ rows: [savedRow(), savedRow({ id: 2, name: 'Frontend', seen_job_ids: ['x'] })] })
      .mockResolvedValue({ rows: [] });
    searchJobs.mockResolvedValueOnce([job('a'), job('b')]).mockResolvedValueOnce([job('x'), job('y')]);

    const summary = await runJobAlerts(urls);

    expect(summary).toEqual({ checked: 2, failed: 0, newJobs: 2, emailsSent: 1, emailEnabled: true });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const email = sendEmail.mock.calls[0][0];
    expect(email.to).toBe('sam@example.test');
    expect(email.subject).toBe('2 new jobs across 2 saved searches');
    expect(email.unsubscribeUrl).toBe(`https://api.example/api/saved-searches/unsubscribe?token=${'f'.repeat(48)}`);
    const lastCall = db.query.mock.calls[db.query.mock.calls.length - 1];
    expect(lastCall[0]).toMatch(/last_emailed_at/);
    expect(lastCall[1]).toEqual([[1, 2]]);
  });

  it('stores new postings without emailing when email is not configured', async () => {
    isEmailConfigured.mockReturnValue(false);
    db.query.mockResolvedValueOnce({ rows: [savedRow()] }).mockResolvedValue({ rows: [] });
    searchJobs.mockResolvedValueOnce([job('b')]);

    const summary = await runJobAlerts(urls);

    expect(summary).toMatchObject({ newJobs: 1, emailsSent: 0, emailEnabled: false });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('keeps going when one search fails', async () => {
    isEmailConfigured.mockReturnValue(true);
    sendEmail.mockResolvedValue(true);
    db.query.mockResolvedValueOnce({ rows: [savedRow(), savedRow({ id: 2, user_id: 8, user_email: 'kim@example.test' })] }).mockResolvedValue({ rows: [] });
    searchJobs.mockRejectedValueOnce(new Error('adzuna down')).mockResolvedValueOnce([job('b')]);

    const summary = await runJobAlerts(urls);

    expect(summary).toMatchObject({ checked: 1, failed: 1, newJobs: 1, emailsSent: 1 });
    expect(sendEmail.mock.calls[0][0].to).toBe('kim@example.test');
  });

  it('only picks searches with alerts on that are due', async () => {
    isEmailConfigured.mockReturnValue(false);
    db.query.mockResolvedValueOnce({ rows: [] });

    await runJobAlerts(urls);

    expect(db.query.mock.calls[0][0]).toMatch(/WHERE s\.alerts_enabled\s+AND \(s\.last_checked_at IS NULL OR s\.last_checked_at < NOW\(\)/);
  });
});

describe('buildAlertEmail', () => {
  it('escapes job text so a posting cannot inject HTML', () => {
    const { html, subject, text } = buildAlertEmail(
      { name: 'Sam Rivera' },
      [{ search: { name: 'Backend <b>' }, jobs: [job('a', { title: '<script>x</script>', salaryMin: 900000, salaryMax: 1200000 })], unsubscribeUrl: 'https://api.example/u' }],
      'https://app.example/jobs',
    );
    expect(subject).toBe('1 new job for "Backend <b>"');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Hi Sam,');
    expect(html).toContain('900,000–1,200,000');
    expect(text).toContain('Stop alerts for this search: https://api.example/u');
  });

  it('lists at most five jobs per search and links to the rest', () => {
    const jobs = Array.from({ length: 8 }, (_, i) => job(`j${i}`));
    const { html } = buildAlertEmail({}, [{ search: { name: 'S' }, jobs, unsubscribeUrl: 'https://u' }], 'https://app/jobs');
    expect((html.match(/<li /g) || [])).toHaveLength(5);
    expect(html).toContain('See 3 more in the app');
  });
});
