-- 006_resume_embeddings.sql
-- Vector embeddings for semantic ("search by meaning") search across a user's resume history.
-- Kept in their own table so `SELECT * FROM resumes` doesn't drag 768 floats into every response,
-- and so the model that produced each vector is recorded (vectors from different models can't be compared).
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS resume_embeddings (
    resume_id INTEGER PRIMARY KEY REFERENCES resumes(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    model VARCHAR(100) NOT NULL,
    embedding vector(768) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Searches are always scoped to one user, whose history is small, so an exact scan of their rows is
-- fast and needs no approximate (HNSW/IVFFlat) index.
CREATE INDEX IF NOT EXISTS idx_resume_embeddings_user_id ON resume_embeddings(user_id);
