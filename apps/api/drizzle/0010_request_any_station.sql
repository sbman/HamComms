ALTER TABLE "race_requests" ADD COLUMN "any_station" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Requests made before this listed no stations to mean "any station".
UPDATE "race_requests" SET "any_station" = true
WHERE "availability" <> 'not_available'
  AND NOT EXISTS (SELECT 1 FROM "request_stations" WHERE "request_id" = "race_requests"."id");
