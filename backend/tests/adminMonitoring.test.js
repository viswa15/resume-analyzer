// backend/tests/adminMonitoring.test.js
// The admin page's monitoring: failure reasons, per-model numbers, voice usage
// and the per-user detail view.
process.env.ADMIN_EMAILS = 'owner@b.com';
process.env.GEMINI_MODEL = 'gemini-a,gemini-b';
process.env.GROQ_API_KEY = 'test-groq';
process.env.GROQ_MODEL = 'groq-x';

jest.mock('../db', () => ({ query: jest.fn() }));
jest.mock('../services/chatService', () => ({
  answerQuestionAboutResume: jest.fn(),
  streamAnswerAboutResume: jest.fn(),
}));

const request = require('supertest');
const db = require('../db');
const { streamAnswerAboutResume } = require('../services/chatService');
const { signToken } = require('../utils/jwt');
const { modelStatus } = require('../utils/geminiClient');
const { recordModelCall } = require('../services/aiCallLog');
const app = require('../app');

const auth = (sub = 1, email = 'owner@b.com') => `Bearer ${signToken({ sub, email })}`;
const settle = () => new Promise((resolve) => setImmediate(resolve));
const usageInserts = () => db.query.mock.calls.filter(([sql]) => /INSERT INTO usage_events/.test(sql));

beforeEach(() => {
  db.query.mockReset();
  process.env.USAGE_TRACKING = 'off';
});

describe('Admin stats', () => {
  it('lists configured models in fallback order, with their numbers, plus retired ones', async () => {
    db.query.mockImplementation(async (sql) => {
      if (/FROM ai_model_calls WHERE[\s\S]*GROUP BY model/.test(sql)) {
        return { rows: [
          { model: 'gemini-b', callsToday: 4, okToday: 3, failedToday: 1, ok30d: 9, backupAnswers30d: 9 },
          { model: 'old-model', callsToday: 0, ok30d: 2 },
        ] };
      }
      if (/AS "answeredToday"/.test(sql)) return { rows: [{ answeredToday: 5, byBackupToday: 3, byGroqToday: 1, answered30d: 20, byBackup30d: 9, byGroq30d: 2 }] };
      if (/NOT e.ok AND COALESCE\(e.status, 0\) <> 429 AND e.created_at/.test(sql) && /LIMIT 50/.test(sql)) {
        return { rows: [{ id: 7, feature: 'chat', status: 503, error: 'Gemini 503 overloaded', userId: 3, email: 'x@y.com' }] };
      }
      if (/FROM users u ORDER BY/.test(sql)) return { rows: [{ id: 1, email: 'owner@b.com' }, { id: 3, email: 'x@y.com' }] };
      return { rows: [] };
    });

    const res = await request(app).get('/api/admin/stats').set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.generatedAt).toEqual(expect.any(String));
    expect(res.body.models.map((m) => [m.name, m.position, m.configured])).toEqual([
      ['gemini-a', 0, true],
      ['gemini-b', 1, true],
      ['groq:groq-x', 2, true],
      ['old-model', null, false],
    ]);
    expect(res.body.models[0]).toMatchObject({ callsToday: 0, ok30d: 0, provider: 'gemini' });
    expect(res.body.models[1]).toMatchObject({ callsToday: 4, failedToday: 1, backupAnswers30d: 9 });
    expect(res.body.models[2]).toMatchObject({ provider: 'groq', rpmLimit: expect.any(Number) });
    expect(res.body.fallback).toMatchObject({ answeredToday: 5, byGroq30d: 2 });
    expect(res.body.failures[0]).toMatchObject({ error: 'Gemini 503 overloaded' });
    expect(res.body.users.map((u) => u.isAdmin)).toEqual([true, false]);
    expect(res.body.voice).toEqual({ enabled: expect.any(Boolean), navigatorEnabled: expect.any(Boolean), features: [] });
  });

  it('copes with an empty database', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const res = await request(app).get('/api/admin/stats').set('Authorization', auth());
    expect(res.status).toBe(200);
    expect(res.body.fallback).toEqual({ answeredToday: 0, byBackupToday: 0, byGroqToday: 0, answered30d: 0, byBackup30d: 0, byGroq30d: 0 });
    expect(res.body.failures).toEqual([]);
  });
});

describe('Admin user detail', () => {
  it('is only for the site owner', async () => {
    const res = await request(app).get('/api/admin/users/3').set('Authorization', auth(3, 'x@y.com'));
    expect(res.status).toBe(403);
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects a bad id and reports a missing account', async () => {
    expect((await request(app).get('/api/admin/users/abc').set('Authorization', auth())).status).toBe(400);
    db.query.mockResolvedValueOnce({ rows: [] });
    expect((await request(app).get('/api/admin/users/99').set('Authorization', auth())).status).toBe(404);
  });

  it('returns resumes, usage, activity and feedback for one account', async () => {
    db.query.mockImplementation(async (sql) => {
      if (/FROM users u WHERE u.id = \$1/.test(sql)) return { rows: [{ id: 3, email: 'x@y.com', name: 'X' }] };
      if (/FROM resumes r WHERE r.user_id/.test(sql)) return { rows: [{ id: 10, fileName: 'cv.pdf', uploadedAt: '2026-12-10T00:00:00.000Z' }] };
      if (/AS "aiToday"/.test(sql)) return { rows: [{ aiToday: 4, voiceToday: 2 }] };
      if (/ORDER BY created_at DESC LIMIT 50/.test(sql)) return { rows: [{ id: 1, feature: 'chat', ok: false, status: 503, error: 'boom', createdAt: '2026-12-15T00:00:00.000Z' }] };
      if (/FROM saved_searches/.test(sql)) return { rows: [{ total: 2, withAlerts: 1 }] };
      return { rows: [] };
    });

    const res = await request(app).get('/api/admin/users/3').set('Authorization', auth());

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: 3, isAdmin: false, lastActiveAt: '2026-12-15T00:00:00.000Z' });
    expect(res.body.usage).toMatchObject({ aiToday: 4, voiceToday: 2, dailyAiLimit: expect.any(Number) });
    expect(res.body.resumes).toHaveLength(1);
    expect(res.body.savedSearches).toEqual({ total: 2, withAlerts: 1 });
    expect(res.body.activity[0].error).toBe('boom');
    // Every query is scoped to the requested account.
    db.query.mock.calls.forEach(([, params]) => expect(params).toEqual([3]));
  });
});

describe('Recording why AI requests fail', () => {
  it('saves the error message of a failed request', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query
      .mockResolvedValueOnce({ rows: [{ used: 0 }] }) // allowance check
      .mockResolvedValue({ rows: [] }); // resume lookup finds nothing -> 404, then the usage insert

    const res = await request(app).post('/api/resumes/1/chat').set('Authorization', auth(5, 'jane@b.com')).send({ question: 'hi' });
    await settle();

    expect(res.status).toBe(404);
    const [, params] = usageInserts()[0];
    expect(params.slice(0, 4)).toEqual([5, 'chat', false, 404]);
    expect(params[5]).toEqual(expect.stringMatching(/not found/i));
  });

  it('counts a chat stream that failed after it started as a failure, with the reason', async () => {
    process.env.USAGE_TRACKING = 'on';
    db.query
      .mockResolvedValueOnce({ rows: [{ used: 0 }] })
      .mockResolvedValueOnce({ rows: [{ id: 4, resume_text: 'r' }] })
      .mockResolvedValue({ rows: [] });
    streamAnswerAboutResume.mockRejectedValue(new Error('Gemini stream from "gemini-a" failed'));

    const res = await request(app).post('/api/resumes/4/chat/stream').set('Authorization', auth(5, 'jane@b.com')).send({ question: 'hi' });
    await settle();

    expect(res.status).toBe(200);
    const [, params] = usageInserts()[0];
    expect(params.slice(0, 4)).toEqual([5, 'chat', false, 500]);
    expect(params[5]).toBe('Gemini stream from "gemini-a" failed');
  });
});

describe('Model call log', () => {
  it('records each model call with its place in the fallback chain', () => {
    process.env.USAGE_TRACKING = 'on';
    db.query.mockResolvedValue({ rows: [] });
    recordModelCall({ model: 'groq:groq-x', label: 'chat', outcome: 'ok', position: 2, durationMs: 900 });
    const insert = db.query.mock.calls.find(([sql]) => /INSERT INTO ai_model_calls/.test(sql));
    expect(insert[1]).toEqual(['groq:groq-x', 'chat', 'ok', null, 2, 900]);
  });

  it('records nothing while usage tracking is off', () => {
    recordModelCall({ model: 'gemini-a', outcome: 'error', status: 503 });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('reports the configured chain with no calls in flight', () => {
    expect(modelStatus()).toEqual([
      expect.objectContaining({ name: 'gemini-a', position: 0, usedThisMinute: 0, dailyQuotaExhaustedUntil: null }),
      expect.objectContaining({ name: 'gemini-b', position: 1 }),
      expect.objectContaining({ name: 'groq:groq-x', provider: 'groq', position: 2 }),
    ]);
  });
});
