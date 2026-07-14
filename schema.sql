CREATE TABLE IF NOT EXISTS posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url TEXT NOT NULL UNIQUE,
  local_archive_path TEXT,
  source_link TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS posts_created_at_idx ON posts (created_at);

CREATE TABLE IF NOT EXISTS bot_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Example: point the scout at an Are.na channel without redeploying.
-- INSERT INTO bot_config (key, value) VALUES ('scout_source_type', 'arena');
-- INSERT INTO bot_config (key, value) VALUES ('scout_source_target', 'your-channel-slug');
