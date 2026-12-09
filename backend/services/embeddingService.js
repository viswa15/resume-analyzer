// backend/services/embeddingService.js
// Semantic search across a user's resume history: Gemini text embeddings stored in Postgres (pgvector).
//
// Called over REST rather than the @google/generative-ai SDK because the SDK can't request a smaller
// vector (outputDimensionality); 768 numbers per resume is plenty for ranking and keeps rows small.

const db = require('../db');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { createRateLimiter } = require('../utils/rateLimiter');

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';
const DIMENSIONS = 768; // must match vector(768) in db/migrations/006_resume_embeddings.sql
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 15_000;
// The model reads about 2,048 tokens; this keeps a resume inside that instead of relying on truncation.
const MAX_DOCUMENT_CHARS = 8_000;
// Max resumes embedded in one backfill pass (one batch request), so a first search stays quick.
const BACKFILL_BATCH = 20;

// Embedding quota is separate from (and larger than) the text models' quota.
const limiter = createRateLimiter(Number(process.env.GEMINI_EMBEDDING_RPM_LIMIT) || 60, 60_000);

const toVectorLiteral = (values) => `[${values.join(',')}]`;

/**
 * Embeds several texts in one request.
 * @param {string[]} texts
 * @param {'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'} taskType - documents and queries are embedded differently.
 * @returns {Promise<number[][]>} One vector per text, in order.
 */
const embedTexts = async (texts, taskType) => {
  await limiter.acquire();
  let response;
  try {
    response = await fetch(`${API_BASE}/${EMBEDDING_MODEL}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_API_KEY || '' },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: DIMENSIONS,
        })),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error(`Embedding request failed: ${err.message}`);
    throw new ApiError(503, 'Search by content is unavailable right now. Please try again shortly.');
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    logger.error(`Embedding request returned ${response.status}: ${body.slice(0, 300)}`);
    throw new ApiError(
      response.status === 429 ? 429 : 503,
      response.status === 429
        ? 'Search by content is busy right now. Please try again in a minute.'
        : 'Search by content is unavailable right now. Please try again shortly.'
    );
  }

  const { embeddings } = await response.json();
  return embeddings.map((e) => e.values);
};

/** The text a resume is embedded from. */
const resumeDocument = (resumeText) => (resumeText || '').replace(/\s+/g, ' ').trim().slice(0, MAX_DOCUMENT_CHARS);

const saveEmbeddings = async (userId, rows, vectors) => {
  for (let i = 0; i < rows.length; i += 1) {
    await db.query(
      `INSERT INTO resume_embeddings (resume_id, user_id, model, embedding)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (resume_id) DO UPDATE SET model = EXCLUDED.model, embedding = EXCLUDED.embedding, created_at = CURRENT_TIMESTAMP;`,
      [rows[i].id, userId, EMBEDDING_MODEL, toVectorLiteral(vectors[i])]
    );
  }
};

/**
 * Embeds one freshly uploaded resume. Best-effort: a failure is logged, and the resume is
 * picked up by the next backfill instead.
 */
const embedResume = async (resumeId, userId, resumeText) => {
  try {
    const [vector] = await embedTexts([resumeDocument(resumeText)], 'RETRIEVAL_DOCUMENT');
    await saveEmbeddings(userId, [{ id: resumeId }], [vector]);
  } catch (err) {
    logger.warn(`Could not embed resume ${resumeId}; it will be embedded on the next search. ${err.message}`);
  }
};

/**
 * Embeds the user's resumes that have no vector yet, or one from a different model
 * (uploads from before this feature, or ones whose upload-time embedding failed).
 * @returns {Promise<number>} How many still need embedding after this pass.
 */
const backfillUserEmbeddings = async (userId) => {
  const { rows } = await db.query(
    `SELECT r.id, r.resume_text
     FROM resumes r
     LEFT JOIN resume_embeddings e ON e.resume_id = r.id AND e.model = $2
     WHERE r.user_id = $1 AND e.resume_id IS NULL
     ORDER BY r.uploaded_at DESC
     LIMIT $3;`,
    [userId, EMBEDDING_MODEL, BACKFILL_BATCH + 1]
  );
  if (rows.length === 0) return 0;

  const batch = rows.slice(0, BACKFILL_BATCH);
  const vectors = await embedTexts(batch.map((r) => resumeDocument(r.resume_text)), 'RETRIEVAL_DOCUMENT');
  await saveEmbeddings(userId, batch, vectors);
  return rows.length - batch.length;
};

/**
 * Picks the passage of a resume that best matches the query's words, for showing next to a result.
 */
const bestSnippet = (resumeText, query, maxLength = 220) => {
  const text = (resumeText || '').replace(/\s+/g, ' ').trim();
  const terms = [...new Set(query.toLowerCase().match(/[a-z0-9+#.]{2,}/g) || [])];
  const sentences = text.split(/(?<=[.!?•])\s+|\s[•▪●]\s/).filter((s) => s.length > 20);

  let best = sentences[0] || text;
  let bestScore = 0;
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    const score = terms.reduce((sum, term) => sum + (lower.includes(term) ? 1 : 0), 0);
    if (score > bestScore) {
      best = sentence;
      bestScore = score;
    }
  }
  return best.length > maxLength ? `${best.slice(0, maxLength - 1).trimEnd()}…` : best;
};

/**
 * Ranks the user's resumes by how closely their content matches the query's meaning.
 * @returns {Promise<{ results: object[], pending: number }>} pending = resumes not yet searchable.
 */
const searchResumes = async (userId, query, limit = 10) => {
  const pending = await backfillUserEmbeddings(userId);
  const [queryVector] = await embedTexts([query], 'RETRIEVAL_QUERY');

  const { rows } = await db.query(
    `SELECT r.id, r.file_name, r.name, r.email, r.uploaded_at, r.resume_rating, r.resume_text,
            1 - (e.embedding <=> $3::vector) AS similarity
     FROM resume_embeddings e
     JOIN resumes r ON r.id = e.resume_id
     WHERE e.user_id = $1 AND e.model = $2
     ORDER BY e.embedding <=> $3::vector
     LIMIT $4;`,
    [userId, EMBEDDING_MODEL, toVectorLiteral(queryVector), limit]
  );

  const results = rows.map(({ resume_text: resumeText, similarity, ...item }) => ({
    ...item,
    similarity: Math.round(Number(similarity) * 1000) / 1000,
    snippet: bestSnippet(resumeText, query),
  }));
  return { results, pending };
};

module.exports = {
  embedTexts,
  embedResume,
  backfillUserEmbeddings,
  searchResumes,
  bestSnippet,
  EMBEDDING_MODEL,
  DIMENSIONS,
};
