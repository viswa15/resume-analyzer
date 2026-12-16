// backend/tests/account.test.js
// Account settings, forgot password, the daily AI allowance and the admin page.
process.env.DAILY_AI_LIMIT = '3';
process.env.ADMIN_EMAILS = 'owner@b.com';

jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn().mockResolvedValue(true),
  isEmailConfigured: jest.fn().mockReturnValue(true),
}));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { sendEmail } = require('../services/emailService');
const { hashCode } = require('../services/emailCodeService');
const { signToken } = require('../utils/jwt');
const app = require('../app');

const auth = (id = 5, email = 'jane@b.com') => `Bearer ${signToken({ sub: id, email })}`;
const userRow = (extra = {}) => ({
  id: 5,
  email: 'jane@b.com',
  name: 'Jane',
  created_at: new Date().toISOString(),
  password_hash: null,
  google_sub: null,
  ...extra,
});

beforeEach(() => {
  db.query.mockReset();
  sendEmail.mockClear();
  process.env.USAGE_TRACKING = 'off';
});

describe('GET /api/account', () => {
  it('returns the profile, sign-in methods and today\'s usage', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query
      .mockResolvedValueOnce({ rows: [userRow({ google_sub: 'g-1' })] })
      .mockResolvedValueOnce({ rows: [{ used: 2 }] });

    const res = await request(app).get('/api/account').set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      email: 'jane@b.com',
      isAdmin: false,
      hasPassword: false,
      hasGoogle: true,
      usage: { used: 2, limit: 3, remaining: 1 },
    });
    expect(res.body.password_hash).toBeUndefined();
  });

  it('requires sign-in', async () => {
    expect((await request(app).get('/api/account')).status).toBe(401);
  });
});

describe('PATCH /api/account', () => {
  it('changes the display name', async () => {
    db.query.mockResolvedValueOnce({ rows: [userRow({ name: 'Jane D' })] });
    const res = await request(app).patch('/api/account').set('Authorization', auth()).send({ name: '  Jane D ' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Jane D');
    expect(db.query.mock.calls[0][1]).toEqual(['Jane D', 5]);
  });

  it('rejects an empty name', async () => {
    const res = await request(app).patch('/api/account').set('Authorization', auth()).send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('POST /api/account/password', () => {
  it('changes the password when the current one is right', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [userRow({ password_hash: await bcrypt.hash('old-password', 4) })] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/account/password')
      .set('Authorization', auth())
      .send({ currentPassword: 'old-password', newPassword: 'new-password' });

    expect(res.status).toBe(204);
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toMatch(/UPDATE users SET password_hash/);
    expect(await bcrypt.compare('new-password', params[0])).toBe(true);
  });

  it('refuses a wrong current password', async () => {
    db.query.mockResolvedValueOnce({ rows: [userRow({ password_hash: await bcrypt.hash('old-password', 4) })] });
    const res = await request(app)
      .post('/api/account/password')
      .set('Authorization', auth())
      .send({ currentPassword: 'guess', newPassword: 'new-password' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/current password is incorrect/);
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('points Google-only accounts at the emailed-code flow', async () => {
    db.query.mockResolvedValueOnce({ rows: [userRow({ google_sub: 'g-1' })] });
    const res = await request(app)
      .post('/api/account/password')
      .set('Authorization', auth())
      .send({ currentPassword: 'x', newPassword: 'new-password' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no password yet/);
  });
});

describe('GET /api/account/export', () => {
  it('downloads everything as JSON without secrets', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [userRow({ password_hash: 'hash', google_sub: 'g-1' })] })
      .mockResolvedValueOnce({ rows: [{ id: 1, file_name: 'cv.pdf' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 9, keywords: 'react', unsubscribe_token: 'secret-token' }] });

    const res = await request(app).get('/api/account/export').set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="shortlist-data-\d{4}-\d{2}-\d{2}\.json"/);
    expect(res.body.resumes).toHaveLength(1);
    expect(res.body.account).toMatchObject({ email: 'jane@b.com', hasPassword: true, signsInWithGoogle: true });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/secret-token|password_hash|"hash"|g-1/);
  });
});

describe('DELETE /api/account', () => {
  it('deletes the account once the email is typed', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [userRow({ email: 'Jane@B.com' })] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app).delete('/api/account').set('Authorization', auth()).send({ confirmEmail: 'JANE@b.com' });

    expect(res.status).toBe(204);
    expect(db.query.mock.calls[1]).toEqual([expect.stringMatching(/DELETE FROM email_codes/), ['jane@b.com']]);
    expect(db.query.mock.calls[2]).toEqual([expect.stringMatching(/DELETE FROM users WHERE id/), [5]]);
  });

  it('refuses when the typed email does not match', async () => {
    db.query.mockResolvedValueOnce({ rows: [userRow()] });
    const res = await request(app).delete('/api/account').set('Authorization', auth()).send({ confirmEmail: 'other@b.com' });
    expect(res.status).toBe(400);
    expect(db.query).toHaveBeenCalledTimes(1);
  });
});

describe('Forgot password', () => {
  it('emails a reset code when the account exists', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [userRow()] }) // find user
      .mockResolvedValueOnce({ rows: [] }) // cooldown check
      .mockResolvedValueOnce({ rows: [] }) // retire old codes
      .mockResolvedValueOnce({ rows: [] }); // insert code

    const res = await request(app).post('/api/auth/password/forgot').send({ email: 'jane@b.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: true, email: 'jane@b.com' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].text).toMatch(/set a new password/);
  });

  it('gives the same answer for an unknown email, without sending anything', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    const res = await request(app).post('/api/auth/password/forgot').send({ email: 'nobody@b.com' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: true, email: 'nobody@b.com' });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sets the new password with the right code and signs in', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ id: 7, code_hash: hashCode('jane@b.com', 'reset', '123456'), payload: null, attempts: 0 }] })
      .mockResolvedValueOnce({ rows: [{ id: 7 }] }) // consume the code
      .mockResolvedValueOnce({ rows: [userRow()] }); // update password

    const res = await request(app)
      .post('/api/auth/password/reset')
      .send({ email: 'jane@b.com', code: '123456', password: 'brand-new-pass' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('jane@b.com');
    const [sql, params] = db.query.mock.calls[2];
    expect(sql).toMatch(/UPDATE users SET password_hash/);
    expect(await bcrypt.compare('brand-new-pass', params[0])).toBe(true);
  });

  it('rejects a short new password before checking the code', async () => {
    const res = await request(app)
      .post('/api/auth/password/reset')
      .send({ email: 'jane@b.com', code: '123456', password: 'short' });
    expect(res.status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('Daily AI allowance', () => {
  const ask = (email = 'jane@b.com') =>
    request(app).post('/api/resumes/1/chat').set('Authorization', auth(5, email)).send({ question: 'hi' });

  it('refuses AI requests once today\'s allowance is used, and records the refusal', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query
      .mockResolvedValueOnce({ rows: [{ used: 3 }] }) // used today
      .mockResolvedValueOnce({ rows: [] }); // record the 429

    const res = await ask();

    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/used today's 3 AI actions/);
    expect(res.body.details).toMatchObject({ used: 3, limit: 3 });
    expect(db.query.mock.calls[1][0]).toMatch(/INSERT INTO usage_events/);
    expect(db.query.mock.calls[1][1]).toEqual([5, 'chat', false, 429, null, null]);
  });

  it('lets admins past the limit without counting', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query.mockResolvedValue({ rows: [] }); // the resume lookup finds nothing -> 404

    const res = await ask('owner@b.com');

    expect(res.status).toBe(404);
    expect(db.query.mock.calls.some(([sql]) => /COUNT\(\*\)::int AS used/.test(sql))).toBe(false);
  });
});

describe('Admin stats', () => {
  it('is only for the site owner', async () => {
    const res = await request(app).get('/api/admin/stats').set('Authorization', auth());
    expect(res.status).toBe(403);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('returns totals, daily series, features and users for an admin', async () => {
    db.query.mockResolvedValue({ rows: [] });
    db.query.mockResolvedValueOnce({
      rows: [{ users: 2, resumes: 3, applications: 1, saved_searches: 0, chat_messages: 4, ai_actions_today: 5, active_users_7d: 1 }],
    });

    const res = await request(app).get('/api/admin/stats').set('Authorization', auth(1, 'Owner@b.com'));

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('totals');
    expect(res.body).toHaveProperty('users');
    expect(res.body.dailyAiLimit).toBe(3);
  });
});
