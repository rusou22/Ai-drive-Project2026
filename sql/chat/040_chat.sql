CREATE TABLE IF NOT EXISTS chat_rooms (
 id uuid PRIMARY KEY, name text NOT NULL, verifier text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_seats (
 token_hash text PRIMARY KEY, room_id uuid NOT NULL REFERENCES chat_rooms ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS chat_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, room_id uuid REFERENCES chat_rooms ON DELETE CASCADE,
 author text, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS chat_history_idx ON chat_messages(room_id,id DESC);

CREATE TABLE IF NOT EXISTS chat_global_seats (slot integer PRIMARY KEY CHECK(slot BETWEEN 1 AND 5),owner text NOT NULL UNIQUE,until_at timestamptz NOT NULL);
