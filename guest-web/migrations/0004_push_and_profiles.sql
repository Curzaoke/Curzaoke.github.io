CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  gig_id TEXT NOT NULL,
  guest_uid TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_gig_guest
  ON push_subscriptions (gig_id, guest_uid);

CREATE TABLE IF NOT EXISTS guest_profiles (
  gig_id TEXT NOT NULL,
  guest_uid TEXT NOT NULL,
  ip_hash TEXT NOT NULL DEFAULT '',
  singer_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (gig_id, guest_uid)
);

CREATE INDEX IF NOT EXISTS idx_profiles_gig_ip
  ON guest_profiles (gig_id, ip_hash);
