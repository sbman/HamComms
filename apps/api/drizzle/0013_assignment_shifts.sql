ALTER TABLE "assignments" ADD COLUMN "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
-- Existing assignments covered their station's whole window.
UPDATE "assignments" a SET "starts_at" = s."opens_at", "ends_at" = s."closes_at"
FROM "stations" s WHERE s."id" = a."station_id";--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "starts_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "ends_at" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_shift" CHECK ("assignments"."ends_at" > "assignments"."starts_at");
