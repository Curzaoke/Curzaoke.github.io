-- Karaoke Desk D1 Schema (Initial Migration)

CREATE TABLE IF NOT EXISTS gigs (
  gig_id TEXT PRIMARY KEY,
  dj_name TEXT NOT NULL DEFAULT 'Curzaoke',
  venue_name TEXT NOT NULL DEFAULT '',
  accepting_requests INTEGER NOT NULL DEFAULT 1,
  pin_required INTEGER NOT NULL DEFAULT 0,
  pin TEXT NOT NULL DEFAULT '',
  relay_online INTEGER NOT NULL DEFAULT 0,
  relay_last_seen INTEGER NOT NULL DEFAULT 0,
  catalog_updated_at TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  gig_id TEXT NOT NULL,
  guest_uid TEXT NOT NULL,
  singer_name TEXT NOT NULL,
  song_title TEXT NOT NULL,
  artist TEXT NOT NULL DEFAULT '',
  track_id TEXT,
  brand TEXT NOT NULL DEFAULT '',
  in_library INTEGER NOT NULL DEFAULT 0,
  youtube_url TEXT NOT NULL DEFAULT '',
  youtube_title TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  dj_note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_requests_gig_created
  ON requests (gig_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_requests_guest
  ON requests (gig_id, guest_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS searches (
  id TEXT PRIMARY KEY,
  gig_id TEXT NOT NULL,
  guest_uid TEXT NOT NULL,
  query TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  results_json TEXT NOT NULL DEFAULT '[]',
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_searches_pending
  ON searches (gig_id, status, created_at ASC);
