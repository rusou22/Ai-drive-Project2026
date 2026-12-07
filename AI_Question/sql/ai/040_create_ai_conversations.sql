CREATE TABLE IF NOT EXISTS ai_conversations (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 50),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ai_conversation_turns (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 conversation_id integer NOT NULL REFERENCES ai_conversations ON DELETE CASCADE,
 prompt text NOT NULL CHECK(length(prompt) BETWEEN 1 AND 2000),
 response_text text NOT NULL CHECK(length(response_text)>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_turn_history ON ai_conversation_turns(conversation_id,id DESC);
