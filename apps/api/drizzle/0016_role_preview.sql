ALTER TABLE "sessions" ADD COLUMN "preview_role" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "preview_data" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "preview_race_id" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_preview" CHECK (("sessions"."preview_role" IS NULL AND "sessions"."preview_data" IS NULL AND "sessions"."preview_race_id" IS NULL) OR ("sessions"."preview_role" IN ('operator', 'coordinator', 'organizer', 'admin') AND "sessions"."preview_data" IN ('live', 'sample')));