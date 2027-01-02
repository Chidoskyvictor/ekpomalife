-- ICT exam results you can share. Every exam is now handed out and marked by the server.

-- One sitting. Guests have no user yet: `device` is a random id kept in their browser, and the sitting becomes theirs when they save.
CREATE TABLE IF NOT EXISTS ict_attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    device TEXT NOT NULL,
    course TEXT NOT NULL,
    question_ids INT[] NOT NULL,
    -- The challenge this sitting answers, if it came from a friend's link
    challenge_code TEXT,
    ambassador TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    seconds INT,
    score SMALLINT,
    answers SMALLINT[],
    -- Handed in on time: counts for challenges and the department ranking
    counted BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS ict_attempts_user_idx ON ict_attempts (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS ict_attempts_device_idx ON ict_attempts (device) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS ict_attempts_challenge_idx ON ict_attempts (challenge_code) WHERE challenge_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS ict_attempts_week_idx ON ict_attempts (finished_at) WHERE counted;

-- The short link for one finished sitting: /c/<code>
CREATE TABLE IF NOT EXISTS ict_challenges (
    code TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL UNIQUE REFERENCES ict_attempts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ₦ for a friend who joined through a challenge: one row for them, one for whoever shared it. A friend pays out once, ever.
CREATE TABLE IF NOT EXISTS ict_rewards (
    id TEXT PRIMARY KEY,
    friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('friend', 'sharer')),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenge_code TEXT NOT NULL,
    amount BIGINT NOT NULL,
    -- waiting: email not confirmed · ready: paid as soon as they have a game · held: the owner checks it · capped: sharer was past the day's limit
    status TEXT NOT NULL CHECK (status IN ('waiting', 'ready', 'paid', 'held', 'refused', 'capped')),
    reason TEXT,
    -- Where the friend's account was made (the network is hashed), to spot one person making many
    device TEXT,
    network TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    decided_at TIMESTAMPTZ,
    UNIQUE (friend_id, role)
);
CREATE INDEX IF NOT EXISTS ict_rewards_user_idx ON ict_rewards (user_id, status);
CREATE INDEX IF NOT EXISTS ict_rewards_held_idx ON ict_rewards (created_at) WHERE status = 'held';

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS email_codes (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    tries SMALLINT NOT NULL DEFAULT 0,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- What happened, for the owner's numbers (/admin/ict)
CREATE TABLE IF NOT EXISTS ict_events (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    device TEXT,
    challenge_code TEXT,
    detail TEXT,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ict_events_name_idx ON ict_events (name, at);
CREATE UNIQUE INDEX IF NOT EXISTS ict_events_returned_once ON ict_events (name, user_id) WHERE name LIKE 'returned_day_%';
