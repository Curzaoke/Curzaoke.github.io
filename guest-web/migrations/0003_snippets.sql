-- TubeChop-style ad-free 20s karaoke video snippet requests

CREATE TABLE IF NOT EXISTS snippet_requests (
  video_id TEXT PRIMARY KEY,
  gig_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  is_trimmed INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snippets_pending
  ON snippet_requests (gig_id, status, created_at ASC);
