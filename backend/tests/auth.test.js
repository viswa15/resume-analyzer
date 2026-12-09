// backend/tests/auth.test.js
jest.mock('../db', () => ({ query: jest.fn() }));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const db = require('../db');
const app = require('../app');

describe('Auth routes', () => {
  it('registers a new user and returns a token', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [] }) // no existing user with this email
      .mockResolvedValueOnce({
        rows: [{ id: 1, email: 'a@b.com', name: 'A', created_at: new Date().toISOString() }],
      });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'a@b.com', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('a@b.com');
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

  it('registers when the optional name is left blank', async () => {
    db.query.mockClear();
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 2, email: 'b@b.com', name: null, created_at: new Date().toISOString() }] });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '   ', email: 'b@b.com', password: 'password123' });

    expect(res.status).toBe(201);
    expect(db.query.mock.calls[1][1][2]).toBeNull(); // stored name
  });

  it('stores emails lowercased and checks duplicates case-insensitively', async () => {
    db.query.mockClear();
    db.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 3, email: 'mixed@b.com', name: null, created_at: new Date().toISOString() }] });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: '  Mixed@B.com ', password: 'password123' });

    expect(res.status).toBe(201);
    expect(db.query.mock.calls[0][0]).toMatch(/LOWER\(email\)/);
    expect(db.query.mock.calls[0][1]).toEqual(['mixed@b.com']);
    expect(db.query.mock.calls[1][1][0]).toBe('mixed@b.com');
  });

  it('logs in regardless of email capitalisation', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockClear();
    db.query.mockResolvedValueOnce({
      rows: [{ id: 1, email: 'a@b.com', password_hash: hash, name: 'A', created_at: new Date().toISOString() }],
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'A@B.COM', password: 'password123' });

    expect(res.status).toBe(200);
    expect(db.query.mock.calls[0][1]).toEqual(['a@b.com']);
  });

  it('rejects duplicate email registration', async () => {
    db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'dup@b.com', password: 'password123' });

    expect(res.status).toBe(409);
  });

  it('logs in with correct credentials', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({
      rows: [{ id: 1, email: 'a@b.com', password_hash: hash, name: 'A', created_at: new Date().toISOString() }],
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
  });

  it('rejects login with the wrong password', async () => {
    const hash = await bcrypt.hash('password123', 10);
    db.query.mockResolvedValueOnce({ rows: [{ id: 1, email: 'a@b.com', password_hash: hash }] });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@b.com', password: 'wrong-password' });

    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated access to /me', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});
