-- TR-4.12: distance search with PostgreSQL's standard contrib modules (no PostGIS).
CREATE EXTENSION IF NOT EXISTS cube;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS earthdistance;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_label" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_latitude" double precision;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_longitude" double precision;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_country_code" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_region_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "home_county" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "distance_unit" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "operator_search_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "users_home_earth" ON "users" USING gist (ll_to_earth("home_latitude", "home_longitude")) WHERE "users"."home_latitude" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "events_earth" ON "events" USING gist (ll_to_earth("latitude", "longitude")) WHERE "events"."latitude" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "events_start_date" ON "events" USING btree ("start_date");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_home_point" CHECK (("users"."home_latitude" IS NULL) = ("users"."home_longitude" IS NULL)
        AND ("users"."home_latitude" IS NULL OR "users"."home_latitude" BETWEEN -90 AND 90)
        AND ("users"."home_longitude" IS NULL OR "users"."home_longitude" BETWEEN -180 AND 180));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_distance_unit" CHECK ("users"."distance_unit" IN ('mi', 'km'));