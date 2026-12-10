// backend/tests/auth.test.js
jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/emailService', () => ({
  sendEmail: jest.fn().mockResolvedValue(true),
  isEmailConfigured: jest.fn().mockReturnValue(true),
}));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { sendEmail, isEmailConfigured } = require('../services/emailService');
const { hashCode } = require('../services/emailCodeService');
const app = require('../app');

const now = () => new Date().toISOString();

// The four queries issueCode runs: cooldown check, retire old codes, insert new code.
const mockIssueCode = () => {
  db.query
    .mockResolvedValueOnce({ rows: [] }) // no code sent in the last minute
    .mockResolvedValueOnce({ rows: [] }) // retire older unused codes
    .mockResolvedValueOnce({ rows: [] }); // insert the new code
};

const codeRow = (email, purpose, code, extra = {}) => ({
  id: 7,
  code_hash: hashCode(email, purpose, code),
  payload: null,
  attempts: 0,
  ...extra,
});

beforeEach(() => {
  db.query.mockReset();
  sendEmail.mockClear();
  sendEmail.mockResolvedValue(true);
  isEmailConfigured.mockReturnValue(true);
});

describe('Sign-up with an email code', () => {
  it('emails a code instead of creating the account straight away', async () => {
    db.query.mockResolvedValueOnce({ rows: [] }); // no existing user
    mockIssueCode();

    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'A', email: 'signup1@b.com', password: 'password123' });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ verificationRequired: true, email: 'signup1@b.com' });
    expect(res.body.token).toBeUndefined();

    const insert = db.query.mock.calls[3];
    expect(insert[0]).toMatch(/INSERT INTO email_codes/);
    const payload = JSON.parse(insert[1][3]);
    expect(payload.name).toBe('A');
    expect(await bcrypt.compare('password123', payload.passwordHash)).toBe(true);

    expect(sendEmail).toHaveBeenCalledTimes(1);
    const email = sendEmail.mock.calls[0][0];
    expect(email.to).toBe('signup1@b.com');
    const code = email.subject.match(/^(\d{6}) is your Shortlist code$/)[1];
    expect(insert[1][2]).toBe(hashCode('signup1@b.com', 'signup', code));
  });

  it('creates the account once the right code is entered', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query
      .mockResolvedValueOnce({ rows: [codeRow('signup2@b.com', 'signup', '123456', { payload: { name: 'B', passwordHash: hash } })] })
      .mockResolvedValueOnce({ rows: [{ id: 7 }] }) // consume the code
      .mockResolvedValueOnce({ rows: [] }) // still no user with this email
      .mockResolvedValueOnce({ rows: [{ id: 2, email: 'signup2@b.com', name: 'B', created_at: now() }] });

    const res = await request(app)
      .post('/api/auth/register/verify')
      .send({ email: 'signup2@b.com', code: '123456' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('signup2@b.com');
    expect(db.query.mock.calls[3][1]).toEqual(['signup2@b.com', hash, 'B']);
  });

  it('rejects a wrong code and counts the attempt', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [codeRow('signup3@b.com', 'signup', '123456')] })
      .mockResolvedValueOnce({ rows: [] }); // attempts + 1

    const res = await request(app)
      .post('/api/auth/register/verify')
      .send({ email: 'signup3@b.com', code: '654321' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/incorrect.*4 tries left/);
    expect(db.query.mock.calls[1][0]).toMatch(/attempts = attempts \+ 1/);
  });

  it('locks the code after five wrong attempts', async () => {
    db.query.mockResolvedValueOnce({ rows: [codeRow('signup4@b.com', 'signup', '123456', { attempts: 5 })] });

    const res = await request(app)
      .post('/api/auth/register/verify')
      .send({ email: 'signup4@b.com', code: '123456' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Too many wrong attempts/);
  });

  it('rejects an expired or missing code', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/auth/register/verify')
      .send({ email: 'signup5@b.com', code: '123456' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/expired/);
  });

  it('refuses a second code within a minute', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] }) // no existing user
      .mockResolvedValueOnce({ rows: [{ created_at: now() }] }); // a code was just sent

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'signup6@b.com', password: 'password123' });

    expect(res.status).toBe(429);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('reports a failure when the email cannot be sent', async () => {
    sendEmail.mockResolvedValueOnce(false);
    db.query.mockResolvedValueOnce({ rows: [] });
    mockIssueCode();

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'signup7@b.com', password: 'password123' });

    expect(res.status).toBe(502);
  });

  it('only accepts six-digit codes', async () => {
    const res = await request(app)
      .post('/api/auth/register/verify')
      .send({ email: 'signup8@b.com', code: '12ab' });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.code[0]).toMatch(/6-digit/);
  });

  it('rejects registration with a short password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: '123' });

    expect(res.status).toBe(400);
  });

  it('explains why a 6-character password is rejected', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: 'abc123' });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.password).toEqual(['Password must be at least 8 characters long.']);
  });

  it('rejects passwords longer than bcrypt can use (72 bytes)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: 'x'.repeat(73) });

    expect(res.status).toBe(400);
    expect(res.body.details.fieldErrors.password[0]).toMatch(/at most 72/);
  });

  it('stores a blank optional name as no name', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    mockIssueCode();

    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '   ', email: 'blank@b.com', password: 'password123' });

    expect(res.status).toBe(202);
    expect(JSON.parse(db.query.mock.calls[3][1][3]).name).toBeNull();
  });

  it('lowercases emails and checks duplicates case-insensitively', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    mockIssueCode();

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: '  Mixed@B.com ', password: 'password123' });

    expect(res.status).toBe(202);
    expect(db.query.mock.calls[0][0]).toMatch(/LOWER\(email\)/);
    expect(db.query.mock.calls[0][1]).toEqual(['mixed@b.com']);
    expect(db.query.mock.calls[3][1][0]).toBe('mixed@b.com');
  });

  it('rejects duplicate email registration', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'dup@b.com', password: 'password123' });

    expect(res.status).toBe(409);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('Password login', () => {
  it('logs in with correct credentials', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({
      rows: [{ id: 1, email: 'a@b.com', password_hash: hash, name: 'A', created_at: now() }],
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  it('logs in regardless of email capitalisation', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({
      rows: [{ id: 1, email: 'a@b.com', password_hash: hash, name: 'A', created_at: now() }],
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'A@B.COM', password: 'password123' });

    expect(res.status).toBe(200);
    expect(db.query.mock.calls[0][1]).toEqual(['a@b.com']);
  });

  it('rejects login with the wrong password', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, email: 'a@b.com', password_hash: hash }] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'wrong-password' });

    expect(res.status).toBe(401);
  });

  it('points Google-only accounts to the other sign-in options', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, email: 'g@b.com', password_hash: null }] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'g@b.com', password: 'whatever1' });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/no password/);
  });
});

describe('Login with an email code', () => {
  it('emails a code to an existing account', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, email: 'code1@b.com' }] });
    mockIssueCode();

    const res = await request(app).post('/api/auth/login/code').send({ email: 'code1@b.com' });

    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('gives the same answer for an unknown email without sending anything', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app).post('/api/auth/login/code').send({ email: 'nobody@b.com' });

    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(true);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('signs in with the right code', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [codeRow('code2@b.com', 'login', '246810')] })
      .mockResolvedValueOnce({ rows: [{ id: 7 }] })
      .mockResolvedValueOnce({ rows: [{ id: 3, email: 'code2@b.com', name: null, created_at: now() }] });

    const res = await request(app)
      .post('/api/auth/login/code/verify')
      .send({ email: 'code2@b.com', code: '246810' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.id).toBe(3);
  });

  it('will not accept a sign-up code for login', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [codeRow('code3@b.com', 'signup', '246810')] }) // stored for another purpose
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post('/api/auth/login/code/verify')
      .send({ email: 'code3@b.com', code: '246810' });

    expect(res.status).toBe(400);
  });

  it('rejects a code that was used at the same moment by another request', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [codeRow('code4@b.com', 'login', '246810')] })
      .mockResolvedValueOnce({ rows: [] }); // already consumed

    const res = await request(app)
      .post('/api/auth/login/code/verify')
      .send({ email: 'code4@b.com', code: '246810' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already been used/);
  });
});

describe('Google sign-in', () => {
  const originalFetch = global.fetch;
  const tokenInfo = (overrides = {}) => ({
    aud: 'client-123.apps.googleusercontent.com',
    iss: 'https://accounts.google.com',
    sub: 'google-sub-1',
    email: 'G.User@gmail.com',
    email_verified: 'true',
    name: 'G User',
    exp: String(Math.floor(Date.now() / 1000) + 600),
    ...overrides,
  });
  const mockGoogle = (info, ok = true) => {
    global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => info });
  };

  beforeEach(() => { process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com'; });
  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.GOOGLE_CLIENT_ID;
  });

  it('creates an account for a new Google user', async () => {
    mockGoogle(tokenInfo());
    db.query
      .mockResolvedValueOnce({ rows: [] }) // no user with this Google id
      .mockResolvedValueOnce({ rows: [] }) // no user with this email
      .mockResolvedValueOnce({ rows: [{ id: 5, email: 'g.user@gmail.com', name: 'G User', created_at: now() }] });

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(201);
    expect(res.body.created).toBe(true);
    expect(res.body.token).toBeDefined();
    expect(db.query.mock.calls[2][1]).toEqual(['g.user@gmail.com', 'G User', 'google-sub-1']);
  });

  it('links Google to an existing account with the same email', async () => {
    mockGoogle(tokenInfo());
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 9, email: 'g.user@gmail.com', password_hash: 'x' }] })
      .mockResolvedValueOnce({ rows: [{ id: 9, email: 'g.user@gmail.com', name: 'G User', created_at: now() }] });

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(200);
    expect(res.body.created).toBe(false);
    expect(res.body.user.id).toBe(9);
    expect(db.query.mock.calls[2][0]).toMatch(/UPDATE users SET google_sub/);
  });

  it('signs in a returning Google user', async () => {
    mockGoogle(tokenInfo());
    db.query.mockResolvedValueOnce({ rows: [{ id: 5, email: 'g.user@gmail.com', name: 'G User', created_at: now() }] });

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(5);
  });

  it('rejects a token issued for a different app', async () => {
    mockGoogle(tokenInfo({ aud: 'someone-else' }));

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(401);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects an unverified Google email', async () => {
    mockGoogle(tokenInfo({ email_verified: 'false' }));

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(401);
  });

  it('rejects a token Google says is invalid', async () => {
    mockGoogle({ error: 'invalid_token' }, false);

    const res = await request(app).post('/api/auth/google').send({ credential: 'bad' });

    expect(res.status).toBe(401);
  });

  it('says so when Google sign-in is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID;

    const res = await request(app).post('/api/auth/google').send({ credential: 'id-token' });

    expect(res.status).toBe(503);
  });
});

describe('Session', () => {
  it('rejects unauthenticated access to /me', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('Auth event logs', () => {
  const logger = require('../utils/logger');
  const { signToken } = require('../utils/jwt');
  let info;
  let warn;
  beforeEach(() => {
    info = jest.spyOn(logger, 'info');
    warn = jest.spyOn(logger, 'warn');
  });
  afterEach(() => {
    info.mockRestore();
    warn.mockRestore();
  });
  const authLines = (spy) => spy.mock.calls.filter(([message]) => String(message).startsWith('auth:'));

  it('logs a successful password sign-in with the user id and no email', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({ rows: [{ id: 5, email: 'log1@b.com', password_hash: hash, name: 'A', created_at: now() }] });

    await request(app).post('/api/auth/login').send({ email: 'log1@b.com', password: 'password123' });

    const [line] = authLines(info);
    expect(line[0]).toBe('auth: signed in (password)');
    expect(line[1]).toMatchObject({ authEvent: 'signed_in', method: 'password', userId: 5 });
    expect(JSON.stringify(line)).not.toContain('log1@b.com');
  });

  it('logs a wrong password as a failed sign-in', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({ rows: [{ id: 6, email: 'log2@b.com', password_hash: hash, name: 'A', created_at: now() }] });

    await request(app).post('/api/auth/login').send({ email: 'log2@b.com', password: 'wrongpass1' });

    const [line] = authLines(warn);
    expect(line[1]).toMatchObject({ authEvent: 'sign_in_failed', method: 'password', userId: 6, reason: 'wrong password' });
  });

  it('records a sign-out for a signed-in user', async () => {
    const token = signToken({ sub: 9, email: 'log3@b.com' });

    const res = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(204);
    const [line] = authLines(info);
    expect(line[1]).toMatchObject({ authEvent: 'signed_out', userId: 9 });
    expect(JSON.stringify(line)).not.toContain('log3@b.com');
  });

  it('requires a session to sign out', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(401);
  });
});
