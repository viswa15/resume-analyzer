// backend/tests/voice.test.js
jest.mock('../db', () => ({ query: jest.fn() }));

const request = require('supertest');
const { signToken } = require('../utils/jwt');
const app = require('../app');

const authHeader = () => `Bearer ${signToken({ sub: 1, email: 'a@b.com' })}`;
const realFetch = global.fetch;

const audioResponse = (bytes) => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => Uint8Array.from(bytes).buffer,
});

beforeEach(() => {
  process.env.ELEVENLABS_API_KEY = 'test-eleven-key';
  global.fetch = jest.fn();
});

afterEach(() => {
  delete process.env.ELEVENLABS_API_KEY;
  global.fetch = realFetch;
});

describe('GET /api/voice/status', () => {
  it('requires auth', async () => {
    expect((await request(app).get('/api/voice/status')).status).toBe(401);
  });

  it('reports whether voice is configured', async () => {
    let res = await request(app).get('/api/voice/status').set('Authorization', authHeader());
    expect(res.body).toEqual({ enabled: true });

    delete process.env.ELEVENLABS_API_KEY;
    res = await request(app).get('/api/voice/status').set('Authorization', authHeader());
    expect(res.body).toEqual({ enabled: false });
  });
});

describe('POST /api/voice/transcribe', () => {
  const upload = () =>
    request(app)
      .post('/api/voice/transcribe')
      .set('Authorization', authHeader())
      .attach('audio', Buffer.from('fake-audio'), { filename: 'q.webm', contentType: 'audio/webm' });

  it('sends the recording to ElevenLabs with the key and returns the transcript', async () => {
    global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ text: '  Is this ready for a senior role? ' }) });

    const res = await upload();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ text: 'Is this ready for a senior role?' });
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.elevenlabs.io/v1/speech-to-text');
    expect(init.headers['xi-api-key']).toBe('test-eleven-key');
    expect(init.body.get('model_id')).toBe('scribe_v2');
    expect(init.body.get('file')).toBeTruthy();
  });

  it('rejects a request with no recording', async () => {
    const res = await request(app).post('/api/voice/transcribe').set('Authorization', authHeader());
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects a non-audio file', async () => {
    const res = await request(app)
      .post('/api/voice/transcribe')
      .set('Authorization', authHeader())
      .attach('audio', Buffer.from('x'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(415);
  });

  it('says so when nothing was heard', async () => {
    global.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ text: '' }) });
    const res = await upload();
    expect(res.status).toBe(422);
  });

  it('answers 503 when no API key is set', async () => {
    delete process.env.ELEVENLABS_API_KEY;
    const res = await upload();
    expect(res.status).toBe(503);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('hides provider error details from the client', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 401, text: async () => 'invalid api key sk_live_123' });
    const res = await upload();
    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain('sk_live_123');
  });
});

describe('POST /api/voice/speak', () => {
  const speak = (body) => request(app).post('/api/voice/speak').set('Authorization', authHeader()).send(body);

  it('returns MP3 audio for the text', async () => {
    global.fetch.mockResolvedValue(audioResponse([1, 2, 3]));

    const res = await speak({ text: 'Your strongest section is experience.' });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/audio\/mpeg/);
    expect(Buffer.from(res.body)).toEqual(Buffer.from([1, 2, 3]));
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toMatch(/^https:\/\/api\.elevenlabs\.io\/v1\/text-to-speech\/[^/?]+\?output_format=mp3_44100_64$/);
    expect(JSON.parse(init.body)).toEqual({ text: 'Your strongest section is experience.', model_id: 'eleven_flash_v2_5' });
  });

  it('caps the text sent for one read-aloud', async () => {
    global.fetch.mockResolvedValue(audioResponse([1]));
    await speak({ text: 'a'.repeat(4000) });
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).text).toHaveLength(2500);
  });

  it('rejects empty text', async () => {
    const res = await speak({ text: '   ' });
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('passes on a busy provider as a 429', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 429, text: async () => 'quota' });
    const res = await speak({ text: 'hello' });
    expect(res.status).toBe(429);
  });
});
