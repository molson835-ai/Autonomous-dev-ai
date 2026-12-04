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

-- Stop accepting writes before the D1 free database storage ceiling is approached.
-- This is a hard cap, not an automatic paid-tier or billing transition.
CREATE TRIGGER IF NOT EXISTS enforce_history_archive_content_cap
BEFORE INSERT ON conversation_messages
WHEN NOT EXISTS (SELECT 1 FROM conversation_messages WHERE session_id = NEW.session_id AND message_id = NEW.message_id)
  AND (SELECT COALESCE(SUM(length(CAST(content AS BLOB))), 0) FROM conversation_messages) + length(CAST(NEW.content AS BLOB)) > 350000000
BEGIN
  SELECT RAISE(ABORT, 'history_archive_capacity_reached');
END;
