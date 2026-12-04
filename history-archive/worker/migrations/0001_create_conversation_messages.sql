CREATE TABLE IF NOT EXISTS conversation_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 6000),
  created_at TEXT NOT NULL,
  UNIQUE(session_id, message_id)
);

CREATE INDEX IF NOT EXISTS conversation_messages_created
  ON conversation_messages(created_at DESC);

CREATE INDEX IF NOT EXISTS conversation_messages_session_created
  ON conversation_messages(session_id, created_at DESC);
