-- Anti-troll & anti-spam schema additions: IP hashing + DJ device bans

ALTER TABLE requests ADD COLUMN ip_hash TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_requests_ip_created
  ON requests (gig_id, ip_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS blocked_guests (
  id TEXT PRIMARY KEY,
  gig_id TEXT NOT NULL,
  guest_uid TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blocked_gig
  ON blocked_guests (gig_id, guest_uid, ip_hash);
