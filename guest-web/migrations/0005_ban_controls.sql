-- Device moderation upgrades: Tonight-Only vs Permanent Bans, Ban Reason, Unblock & Ban History

ALTER TABLE blocked_guests ADD COLUMN permanent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blocked_guests ADD COLUMN reason TEXT NOT NULL DEFAULT '';
ALTER TABLE blocked_guests ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE blocked_guests ADD COLUMN unblocked_at INTEGER;

CREATE INDEX IF NOT EXISTS idx_blocked_gig_active
  ON blocked_guests (gig_id, active, created_at DESC);
