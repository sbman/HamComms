ALTER TABLE "gear_categories" ADD COLUMN "is_radio" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "gear_items" ADD COLUMN "band_codes" text[] DEFAULT '{}'::text[] NOT NULL;