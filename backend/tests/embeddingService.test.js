// backend/tests/embeddingService.test.js
jest.mock('../db', () => ({ query: jest.fn() }));

const db = require('../db');
const { searchResumes, embedResume, backfillUserEmbeddings, bestSnippet, EMBEDDING_MODEL } = require('../services/embeddingService');

const vector = (seed) => Array.from({ length: 768 }, (_, i) => ((i + seed) % 7) / 7);
const okEmbeddings = (count) => ({
  ok: true,
  json: async () => ({ embeddings: Array.from({ length: count }, (_, i) => ({ values: vector(i) })) }),
});

beforeEach(() => {
  db.query.mockReset();
  global.fetch = jest.fn();
});

describe('bestSnippet', () => {
  const text = 'Jane Doe. Software engineer with eight years of experience. '
    + 'Led the migration of 40 services to Kubernetes on AWS. Mentored four junior developers on React.';

  it('picks the sentence that shares the most words with the query', () => {
    expect(bestSnippet(text, 'kubernetes migration')).toBe('Led the migration of 40 services to Kubernetes on AWS.');
  });

  it('falls back to the first sentence when nothing matches', () => {
    expect(bestSnippet(text, 'zzz')).toBe('Software engineer with eight years of experience.');
  });

  it('shortens long passages', () => {
    const snippet = bestSnippet(`${'word '.repeat(200)}.`, 'word', 50);
    expect(snippet.length).toBeLessThanOrEqual(50);
    expect(snippet.endsWith('…')).toBe(true);
  });
});

describe('searchResumes', () => {
  it('backfills missing embeddings, then ranks resumes with a query embedding', async () => {
    db.query
      .mockResolvedValueOnce({ rows: [{ id: 5, resume_text: 'Old resume about Kubernetes.' }] }) // missing embeddings
      .mockResolvedValueOnce({ rows: [] }) // save backfilled vector
      .mockResolvedValueOnce({ rows: [{ id: 5, file_name: 'cv.pdf', resume_text: 'Led a Kubernetes migration.', similarity: '0.71234' }] });
    global.fetch
      .mockResolvedValueOnce(okEmbeddings(1)) // backfill
      .mockResolvedValueOnce(okEmbeddings(1)); // query

    const { results, pending } = await searchResumes(1, 'kubernetes');

    expect(pending).toBe(0);
    expect(results).toEqual([{ id: 5, file_name: 'cv.pdf', similarity: 0.712, snippet: 'Led a Kubernetes migration.' }]);

    const backfillBody = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(backfillBody.requests[0]).toMatchObject({ taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 768 });
    const queryBody = JSON.parse(global.fetch.mock.calls[1][1].body);
    expect(queryBody.requests[0]).toMatchObject({ taskType: 'RETRIEVAL_QUERY', content: { parts: [{ text: 'kubernetes' }] } });

    const [rankSql, rankParams] = db.query.mock.calls[2];
    expect(rankSql).toMatch(/WHERE e\.user_id = \$1 AND e\.model = \$2/);
    expect(rankSql).toMatch(/ORDER BY e\.embedding <=> \$3::vector/);
    expect(rankParams[0]).toBe(1);
    expect(rankParams[1]).toBe(EMBEDDING_MODEL);
    expect(rankParams[2]).toMatch(/^\[[\d.,e-]+\]$/);
  });

  it('skips the backfill request when every resume is already embedded', async () => {
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    global.fetch.mockResolvedValueOnce(okEmbeddings(1));

    const { results } = await searchResumes(1, 'python');

    expect(results).toEqual([]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('turns a Gemini rate limit into a friendly 429', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    global.fetch.mockResolvedValueOnce({ ok: false, status: 429, text: async () => 'quota' });

    await expect(searchResumes(1, 'python')).rejects.toMatchObject({ statusCode: 429 });
  });

  it('turns a network failure into a 503', async () => {
    db.query.mockResolvedValueOnce({ rows: [] });
    global.fetch.mockRejectedValueOnce(new Error('fetch failed'));

    await expect(searchResumes(1, 'python')).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('backfillUserEmbeddings', () => {
  it('embeds at most 20 resumes per pass and reports how many are left', async () => {
    const missing = Array.from({ length: 21 }, (_, i) => ({ id: i + 1, resume_text: `resume ${i}` }));
    db.query.mockResolvedValueOnce({ rows: missing });
    db.query.mockResolvedValue({ rows: [] });
    global.fetch.mockResolvedValueOnce(okEmbeddings(20));

    const left = await backfillUserEmbeddings(7);

    expect(left).toBe(1);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).requests).toHaveLength(20);
    expect(db.query).toHaveBeenCalledTimes(21); // 1 select + 20 saves
  });
});

describe('embedResume', () => {
  it('never throws, so a failed embedding cannot break an upload', async () => {
    global.fetch.mockRejectedValueOnce(new Error('fetch failed'));
    await expect(embedResume(1, 1, 'text')).resolves.toBeUndefined();
    expect(db.query).not.toHaveBeenCalled();
  });
});
