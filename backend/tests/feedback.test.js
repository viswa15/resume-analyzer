// backend/tests/feedback.test.js
jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn().mockResolvedValue(true),
  isEmailConfigured: jest.fn().mockReturnValue(true),
}));

const request = require('supertest');
const db = require('../db');
const { sendEmail, isEmailConfigured } = require('../services/emailService');
const { signToken } = require('../utils/jwt');
const { buildReminderEmail } = require('../services/feedbackService');
const app = require('../app');

const auth = () => `Bearer ${signToken({ sub: 7, email: 'friend@b.com' })}`;
const TOKEN = 'a'.repeat(48);

beforeEach(() => {
  db.query.mockReset();
  sendEmail.mockClear();
  sendEmail.mockResolvedValue(true);
  isEmailConfigured.mockReturnValue(true);
  process.env.USAGE_TRACKING = 'off';
  delete process.env.CRON_SECRET;
  delete process.env.ADMIN_EMAILS;
});

describe('POST /api/feedback', () => {
  const post = (body) => request(app).post('/api/feedback').set('Authorization', auth()).send(body);

  it('requires auth', async () => {
    expect((await request(app).post('/api/feedback').send({ rating: 5 })).status).toBe(401);
  });

  it('rejects a rating outside 1-5', async () => {
    expect((await post({ rating: 0 })).status).toBe(400);
    expect((await post({ rating: 6 })).status).toBe(400);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('saves the rating, comment and page, and marks the prompt as seen', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, rating: 4, comment: 'Nice', created_at: 'now' }] }).mockResolvedValueOnce({ rows: [] });

    const res = await post({ rating: 4, comment: '  Nice  ', page: '/jobs', source: 'prompt' });

    expect(res.status).toBe(201);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO feedback/);
    expect(params).toEqual([7, 4, 'Nice', '/jobs', 'prompt']);
    expect(db.query.mock.calls[1][0]).toMatch(/feedback_prompt_dismissed_at/);
  });

  it('does not let a signed-in user claim the email source', async () => {
    expect((await post({ rating: 3, source: 'email' })).status).toBe(400);
  });
});

describe('GET /api/feedback/status', () => {
  const status = () => request(app).get('/api/feedback/status').set('Authorization', auth());

  it('shows the prompt after enough AI actions when not answered or dismissed', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query.mockResolvedValueOnce({ rows: [{ given: false, dismissed: false, aiActions: 3 }] });
    expect((await status()).body).toEqual({ given: false, showPrompt: true });
  });

  it('hides it before the third AI action, after feedback, or once dismissed', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query.mockResolvedValueOnce({ rows: [{ given: false, dismissed: false, aiActions: 2 }] });
    expect((await status()).body.showPrompt).toBe(false);
    db.query.mockResolvedValueOnce({ rows: [{ given: true, dismissed: false, aiActions: 9 }] });
    expect((await status()).body.showPrompt).toBe(false);
    db.query.mockResolvedValueOnce({ rows: [{ given: false, dismissed: true, aiActions: 9 }] });
    expect((await status()).body.showPrompt).toBe(false);
  });
});

describe('POST /api/feedback/email (from the reminder email, no sign-in)', () => {
  const post = (body) => request(app).post('/api/feedback/email').send(body);

  it('rejects a malformed or unknown token', async () => {
    expect((await post({ token: 'nope', rating: 5 })).status).toBe(400);
    db.query.mockResolvedValueOnce({ rows: [] });
    expect((await post({ token: TOKEN, rating: 5 })).status).toBe(404);
  });

  it('saves the tapped rating, then adds the comment to the same row', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ id: 7, name: 'Ravi Kumar' }] })
      .mockResolvedValueOnce({ rows: [{ id: 31, rating: 5, comment: null }] })
      .mockResolvedValueOnce({ rows: [] });
    const first = await post({ token: TOKEN, rating: 5 });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ id: 31, rating: 5, firstName: 'Ravi' });
    expect(db.query.mock.calls[1][1]).toEqual([7, 5, null]);

    db.query
      .mockResolvedValueOnce({ rows: [{ id: 7, name: 'Ravi Kumar' }] })
      .mockResolvedValueOnce({ rows: [{ id: 31, rating: 4, comment: 'Jobs page is great' }] });
    const second = await post({ token: TOKEN, rating: 4, comment: 'Jobs page is great', id: 31 });
    expect(second.status).toBe(200);
    const [sql, params] = db.query.mock.calls[4];
    expect(sql).toMatch(/UPDATE feedback/);
    expect(params).toEqual([31, 7, 4, 'Jobs page is great']);
  });
});

describe('GET /api/feedback/unsubscribe', () => {
  it('opts the user out of feedback emails', async () => {
    db.query.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).get(`/api/feedback/unsubscribe?token=${TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain("won't ask again");
    expect(db.query.mock.calls[0][0]).toMatch(/feedback_opt_out = TRUE/);
  });

  it('says so for an unknown link', async () => {
    const res = await request(app).get('/api/feedback/unsubscribe?token=bad');
    expect(res.status).toBe(404);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('POST /api/internal/feedback-reminders/run', () => {
  const run = (secret = 'cron-secret') => request(app).post('/api/internal/feedback-reminders/run').set('Authorization', `Bearer ${secret}`);

  it('does not exist without CRON_SECRET, and needs the right secret', async () => {
    expect((await run()).status).toBe(404);
    process.env.CRON_SECRET = 'cron-secret';
    expect((await run('wrong')).status).toBe(401);
  });

  it('emails due users once, skipping the site owner, and releases the claim if sending fails', async () => {
    process.env.CRON_SECRET = 'cron-secret';
    process.env.ADMIN_EMAILS = 'owner@b.com';
    db.query
      .mockResolvedValueOnce({ rows: [
        { id: 1, email: 'owner@b.com', name: 'Owner' },
        { id: 2, email: 'a@b.com', name: 'Asha Rao' },
        { id: 3, email: 'c@b.com', name: null },
      ] })
      .mockResolvedValueOnce({ rows: [{ feedback_token: TOKEN }] }) // claim user 2
      .mockResolvedValueOnce({ rows: [{ feedback_token: TOKEN }] }) // claim user 3
      .mockResolvedValueOnce({ rows: [] }); // release user 3
    sendEmail.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const res = await run();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ emailConfigured: true, due: 3, sent: 1, failed: 1 });
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[0][0].to).toBe('a@b.com');
    const dueSql = db.query.mock.calls[0][0];
    expect(dueSql).toMatch(/feedback_email_sent_at IS NULL/);
    expect(dueSql).toMatch(/NOT u\.feedback_opt_out/);
    expect(dueSql).toMatch(/NOT EXISTS \(SELECT 1 FROM feedback/);
    expect(db.query.mock.calls[1][0]).toMatch(/WHERE id = \$1 AND feedback_email_sent_at IS NULL/);
    expect(db.query.mock.calls[3][0]).toMatch(/SET feedback_email_sent_at = NULL/);
  });

  it('does nothing when email is not configured', async () => {
    process.env.CRON_SECRET = 'cron-secret';
    isEmailConfigured.mockReturnValue(false);
    const res = await run();
    expect(res.body).toMatchObject({ emailConfigured: false, sent: 0 });
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('reminder email', () => {
  it('has five one-tap rating links and a "don\'t ask again" link, with the name escaped', () => {
    const email = buildReminderEmail({ name: '<b>Ravi</b> K', token: TOKEN, appUrl: 'https://app.test', apiBaseUrl: 'https://api.test' });
    for (let rating = 1; rating <= 5; rating += 1) {
      expect(email.html).toContain(`https://app.test/feedback?token=${TOKEN}&amp;rating=${rating}`.replace('&amp;', '&'));
    }
    expect(email.unsubscribeUrl).toBe(`https://api.test/api/feedback/unsubscribe?token=${TOKEN}`);
    expect(email.html).toContain('&lt;b&gt;Ravi&lt;/b&gt;');
    expect(email.text).toContain('Hi <b>Ravi</b>,');
  });
});
