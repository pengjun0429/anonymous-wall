CREATE TABLE IF NOT EXISTS urls (
  code TEXT PRIMARY KEY,
  target_url TEXT NOT NULL,
  created_at TEXT NOT NULL,
  clicks INTEGER DEFAULT 0,
  created_by TEXT,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  expires_at INTEGER NOT NULL
);
