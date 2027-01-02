-- Messages: delete for me, delete for everyone, delete a whole chat (your side only), pin a chat.

-- Delete for everyone: the row stays as "message deleted"; its words are wiped (unless someone reported it).
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Delete for me: hidden from this player only.
CREATE TABLE IF NOT EXISTS chat_hidden (
    message_seq BIGINT NOT NULL REFERENCES chat_messages(seq) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (message_seq, user_id)
);

-- Deleting a chat hides everything up to this message for that player; a new message brings the chat back.
ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS cleared_seq BIGINT NOT NULL DEFAULT 0;
ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ;
