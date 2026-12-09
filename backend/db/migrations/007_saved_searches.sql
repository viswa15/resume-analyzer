-- 007_saved_searches.sql
-- Saved job searches with daily alerts for new matching postings.
-- seen_job_ids remembers which postings were already shown (capped in code), so an alert only
-- contains jobs that are new since the last check. new_jobs holds the latest unseen matches for the app.
CREATE TABLE IF NOT EXISTS saved_searches (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    what VARCHAR(200) NOT NULL,
    location VARCHAR(120),
    max_days_old INTEGER,
    salary_min INTEGER,
    salary_max INTEGER,
    employment_type VARCHAR(20)
        CHECK (employment_type IS NULL OR employment_type IN ('full_time', 'part_time', 'contract', 'permanent')),
    alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    seen_job_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    new_jobs JSONB NOT NULL DEFAULT '[]'::jsonb,
    new_count INTEGER NOT NULL DEFAULT 0,
    unsubscribe_token VARCHAR(64) NOT NULL UNIQUE,
    last_checked_at TIMESTAMP WITH TIME ZONE,
    last_emailed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_saved_searches_user_id ON saved_searches(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_searches_due ON saved_searches(last_checked_at) WHERE alerts_enabled;
