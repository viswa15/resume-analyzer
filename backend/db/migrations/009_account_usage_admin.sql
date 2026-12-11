-- Account self-service, a daily AI allowance per user, and usage numbers for the admin page.

-- "Forgot password" (and "add a password" for Google-only accounts) uses an emailed code.
ALTER TABLE email_codes DROP CONSTRAINT IF EXISTS email_codes_purpose_check;
ALTER TABLE email_codes ADD CONSTRAINT email_codes_purpose_check
    CHECK (purpose IN ('signup', 'login', 'reset'));

-- One row per AI action attempt (upload analysis, JD match, tailor, chat, cover letter,
-- bullet rewrite, content search). ok = the request succeeded. Successful rows count
-- toward the user's daily allowance; failed ones are kept for the admin page.
-- user_id survives account deletion as NULL so totals stay correct without keeping
-- anything that identifies the person.
CREATE TABLE IF NOT EXISTS usage_events (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    feature VARCHAR(40) NOT NULL,
    ok BOOLEAN NOT NULL,
    status INTEGER,
    duration_ms INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_usage_events_user_day ON usage_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_events_created ON usage_events(created_at);
