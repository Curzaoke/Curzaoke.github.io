-- Duet Partner Finder + Last Orders / Last Call Countdown

ALTER TABLE gigs ADD COLUMN last_call_ends_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE gigs ADD COLUMN last_call_message TEXT NOT NULL DEFAULT '';

ALTER TABLE requests ADD COLUMN seeking_duet INTEGER NOT NULL DEFAULT 0;
ALTER TABLE requests ADD COLUMN duet_preference TEXT NOT NULL DEFAULT 'any';
ALTER TABLE requests ADD COLUMN duet_partner_name TEXT NOT NULL DEFAULT '';
ALTER TABLE requests ADD COLUMN duet_partner_uid TEXT NOT NULL DEFAULT '';
