-- User feedback: a 1-5 star rating with an optional comment, from the in-app
-- form, the one-time in-app prompt, or the reminder email.
CREATE TABLE IF NOT EXISTS feedback (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    page VARCHAR(200),
    source VARCHAR(20) NOT NULL CHECK (source IN ('menu', 'prompt', 'email')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at);

-- Per-user feedback state:
--   feedback_prompt_dismissed_at  the in-app "How's Shortlist so far?" card was answered or closed
--   feedback_email_sent_at        the one reminder email went out (it is never sent twice)
--   feedback_opt_out              "don't ask me again" from the email
--   feedback_token                random credential in email links, so rating from the email
--                                 works without signing in
ALTER TABLE users ADD COLUMN IF NOT EXISTS feedback_prompt_dismissed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS feedback_email_sent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS feedback_opt_out BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS feedback_token VARCHAR(48) UNIQUE;
