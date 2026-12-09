// backend/tests/savedSearches.test.js
jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/jobAlertService', () => ({
  ...jest.requireActual('../services/jobAlertService'),
  fetchCurrentJobIds: jest.fn(),
  runJobAlerts: jest.fn(),
}));

const request = require('supertest');
const db = require('../db');
const { fetchCurrentJobIds, runJobAlerts } = require('../services/jobAlertService');
const { signToken } = require('../utils/jwt');
const app = require('../app');

const authHeader = () => `Bearer ${signToken({ sub: 1, email: 'a@b.com' })}`;
const TOKEN = 'a'.repeat(48);

beforeEach(() => {
  db.query.mockReset();
  fetchCurrentJobIds.mockReset();
  runJobAlerts.mockReset();
  delete process.env.CRON_SECRET;
});

describe('saved searches', () => {
  it('requires auth', async () => {
    expect((await request(app).get('/api/saved-searches')).status).toBe(401);
  });

  it('lists the caller\'s searches without the seen ids or unsubscribe token', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, name: 'Backend' }] });

    const res = await request(app).get('/api/saved-searches').set('Authorization', authHeader());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [{ id: 1 }], limit: 5 });
    expect(db.query.mock.calls[0][0]).not.toMatch(/seen_job_ids|unsubscribe_token/);
    expect(db.query.mock.calls[0][1]).toEqual([1]);
  });

  it('creates a search with today\'s results marked as seen', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ count: 0 }] }).mockResolvedValueOnce({ rows: [{ id: 3, name: 'backend in Pune' }] });
    fetchCurrentJobIds.mockResolvedValue(['j1', 'j2']);

    const res = await request(app).post('/api/saved-searches').set('Authorization', authHeader())
      .send({ what: 'backend', location: 'Pune', employmentType: 'full_time' });

    expect(res.status).toBe(201);
    const params = db.query.mock.calls[1][1];
    expect(params.slice(0, 4)).toEqual([1, 'backend in Pune', 'backend', 'Pune']);
    expect(params[7]).toBe('full_time');
    expect(params[8]).toBe(true);
    expect(JSON.parse(params[9])).toEqual(['j1', 'j2']);
    expect(params[10]).toMatch(/^[a-f0-9]{48}$/);
    expect(params[11]).toBeInstanceOf(Date);
  });

  it('still saves when the seeding search fails, leaving it for the first run', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ count: 0 }] }).mockResolvedValueOnce({ rows: [{ id: 3 }] });
    fetchCurrentJobIds.mockResolvedValue(null);

    const res = await request(app).post('/api/saved-searches').set('Authorization', authHeader()).send({ what: 'backend' });

    expect(res.status).toBe(201);
    expect(db.query.mock.calls[1][1][11]).toBeNull();
  });

  it('caps saved searches at five per user', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ count: 5 }] });

    const res = await request(app).post('/api/saved-searches').set('Authorization', authHeader()).send({ what: 'backend' });

    expect(res.status).toBe(409);
    expect(fetchCurrentJobIds).not.toHaveBeenCalled();
  });

  it('rejects a search without keywords', async () => {
    const res = await request(app).post('/api/saved-searches').set('Authorization', authHeader()).send({ what: ' ' });
    expect(res.status).toBe(400);
  });

  it('turns alerts off for the owner only', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 3, alerts_enabled: false }] });

    const res = await request(app).patch('/api/saved-searches/3').set('Authorization', authHeader()).send({ alertsEnabled: false });

    expect(res.status).toBe(200);
    expect(db.query.mock.calls[0][1]).toEqual(['3', 1, null, false]);
  });

  it('returns 404 for someone else\'s search and for non-numeric ids', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 0 });
    expect((await request(app).delete('/api/saved-searches/9').set('Authorization', authHeader())).status).toBe(404);
    expect((await request(app).delete('/api/saved-searches/abc').set('Authorization', authHeader())).status).toBe(404);
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('marks new postings as seen', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 3, new_count: 0 }] });
    const res = await request(app).post('/api/saved-searches/3/seen').set('Authorization', authHeader());
    expect(res.status).toBe(200);
    expect(db.query.mock.calls[0][0]).toMatch(/new_count = 0/);
  });
});

describe('unsubscribe link', () => {
  it('turns alerts off without signing in', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ name: 'Backend' }] });

    const res = await request(app).get(`/api/saved-searches/unsubscribe?token=${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.text).toContain('Alerts turned off');
    expect(db.query.mock.calls[0][1]).toEqual([TOKEN]);
  });

  it('supports one-click POST from mail apps', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ name: 'Backend' }] });
    expect((await request(app).post(`/api/saved-searches/unsubscribe?token=${TOKEN}`)).status).toBe(200);
  });

  it('does not query the database for a malformed token', async () => {
    const res = await request(app).get('/api/saved-searches/unsubscribe?token=nope');
    expect(res.status).toBe(404);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('POST /api/internal/job-alerts/run', () => {
  it('does not exist until CRON_SECRET is configured', async () => {
    const res = await request(app).post('/api/internal/job-alerts/run').set('Authorization', 'Bearer anything');
    expect(res.status).toBe(404);
    expect(runJobAlerts).not.toHaveBeenCalled();
  });

  it('rejects a wrong secret', async () => {
    process.env.CRON_SECRET = 'right-secret';
    const res = await request(app).post('/api/internal/job-alerts/run').set('Authorization', 'Bearer wrong-secret');
    expect(res.status).toBe(401);
    expect(runJobAlerts).not.toHaveBeenCalled();
  });

  it('runs the alerts with the right secret', async () => {
    process.env.CRON_SECRET = 'right-secret';
    process.env.APP_URL = 'https://app.example/';
    runJobAlerts.mockResolvedValue({ checked: 2, failed: 0, newJobs: 3, emailsSent: 1, emailEnabled: true });

    const res = await request(app).post('/api/internal/job-alerts/run').set('Authorization', 'Bearer right-secret');

    expect(res.status).toBe(200);
    expect(res.body.newJobs).toBe(3);
    expect(runJobAlerts).toHaveBeenCalledWith({ apiBaseUrl: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/), appUrl: 'https://app.example/jobs' });
    delete process.env.APP_URL;
  });
});
