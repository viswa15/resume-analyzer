-- More detail for the admin page.
-- usage_events.error: why a request failed (the server-side message, which
-- users never see for 5xx). Cleared after 30 days; the row itself stays.
ALTER TABLE usage_events ADD COLUMN IF NOT EXISTS error VARCHAR(300);

-- One row per call to one AI model, including retries and fallbacks, so the
-- admin page can show which models answer, which fail, and how often a backup
-- model had to step in. Holds no user data and is pruned after 30 days.
CREATE TABLE IF NOT EXISTS ai_model_calls (
    id SERIAL PRIMARY KEY,
    model VARCHAR(100) NOT NULL,
    label VARCHAR(40),
    outcome VARCHAR(20) NOT NULL,          -- ok | error | timeout
    status INTEGER,
    chain_position SMALLINT NOT NULL DEFAULT 0, -- 0 = first choice, >0 = a backup model
    duration_ms INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_model_calls_created ON ai_model_calls(created_at);
