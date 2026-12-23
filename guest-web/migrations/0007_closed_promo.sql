-- Closed / Next Show Promo Card & Social Links for Curzaoke

ALTER TABLE gigs ADD COLUMN promo_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE gigs ADD COLUMN promo_next_when TEXT NOT NULL DEFAULT '';
ALTER TABLE gigs ADD COLUMN promo_message TEXT NOT NULL DEFAULT '';
ALTER TABLE gigs ADD COLUMN promo_facebook_url TEXT NOT NULL DEFAULT '';
ALTER TABLE gigs ADD COLUMN promo_instagram_url TEXT NOT NULL DEFAULT '';
ALTER TABLE gigs ADD COLUMN promo_tiktok_url TEXT NOT NULL DEFAULT '';
ALTER TABLE gigs ADD COLUMN promo_booking_url TEXT NOT NULL DEFAULT '';
