-- Players: one row per device (random UUID made in the browser). No IP, no email.
CREATE TABLE players (
  id TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,          -- ms since epoch
  last_seen INTEGER NOT NULL,
  device TEXT NOT NULL CHECK (device IN ('phone', 'tablet', 'desktop'))
);
CREATE INDEX idx_players_first_seen ON players (first_seen);
CREATE INDEX idx_players_last_seen ON players (last_seen);

-- Raw analytics events, kept 90 days (the daily cron rolls them up first).
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  name TEXT NOT NULL,
  stage_id INTEGER,
  props TEXT,                           -- JSON object or NULL
  ts INTEGER NOT NULL,                  -- client time, ms
  received_at INTEGER NOT NULL,         -- server time, ms
  day TEXT NOT NULL                     -- YYYY-MM-DD (UTC) of received_at
);
CREATE INDEX idx_events_received_at ON events (received_at);
CREATE INDEX idx_events_name_stage ON events (name, stage_id);
CREATE INDEX idx_events_day_name ON events (day, name);

-- Daily totals that outlive the raw events. stage_id 0 = not stage-specific; key = extra
-- dimension such as a device kind, fail kind, upgrade id or region id ('' when none).
CREATE TABLE daily_stats (
  day TEXT NOT NULL,
  metric TEXT NOT NULL,
  stage_id INTEGER NOT NULL DEFAULT 0,
  key TEXT NOT NULL DEFAULT '',
  value REAL NOT NULL,
  PRIMARY KEY (day, metric, stage_id, key)
);

-- Days already rolled up (live queries read raw events only for days not listed here).
CREATE TABLE rollup_days (
  day TEXT PRIMARY KEY,
  rolled_at INTEGER NOT NULL
);

CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  stage_id INTEGER,
  source TEXT NOT NULL CHECK (source IN ('menu', 'after_win')),
  device TEXT NOT NULL CHECK (device IN ('phone', 'tablet', 'desktop')),
  app_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  handled_at INTEGER
);
CREATE INDEX idx_feedback_created ON feedback (created_at);
CREATE INDEX idx_feedback_handled ON feedback (handled_at);

-- Registered Pilots. name_key is the Pilot Name lowercased, for case-insensitive uniqueness.
CREATE TABLE pilots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL UNIQUE,
  pilot_name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  pilot_code TEXT NOT NULL UNIQUE,
  hidden INTEGER NOT NULL DEFAULT 0,
  registered_at INTEGER NOT NULL
);

-- Coin Gifts (Registration Reward and Admin gifts). received_at NULL = still waiting.
CREATE TABLE gifts (
  id TEXT PRIMARY KEY,
  pilot_id INTEGER NOT NULL REFERENCES pilots (id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  message TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('registration', 'admin')),
  created_at INTEGER NOT NULL,
  received_at INTEGER,
  created_by TEXT                       -- Admin GitHub login; NULL for the Registration Reward
);
CREATE INDEX idx_gifts_pilot_waiting ON gifts (pilot_id, received_at);
-- At most one Registration Reward per Pilot
CREATE UNIQUE INDEX idx_gifts_one_registration ON gifts (pilot_id) WHERE kind = 'registration';
