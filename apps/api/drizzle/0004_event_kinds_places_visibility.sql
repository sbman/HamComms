CREATE TABLE "event_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid,
	"invitation_id" uuid,
	"email" text NOT NULL,
	"invited_by" uuid,
	"declined_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_invitations_someone" CHECK ("event_invitations"."user_id" IS NOT NULL OR "event_invitations"."invitation_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "geocode_cache" (
	"query" text PRIMARY KEY NOT NULL,
	"results" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_throttle" (
	"service" text PRIMARY KEY NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_status";--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "status" SET DEFAULT 'draft';--> statement-breakpoint
-- Nullable until 0005 seeds the event types and gives existing events one.
ALTER TABLE "events" ADD COLUMN "event_type_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "country_code" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "region_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "region_code" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "geocoded" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "visibility" text DEFAULT 'public' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "public_listing" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "copied_from_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "event_invitations_per_week" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "invite_min_account_days" integer DEFAULT 14 NOT NULL;--> statement-breakpoint
ALTER TABLE "stations" ADD COLUMN "is_mobile" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_invitations" ADD CONSTRAINT "event_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_types_name_unique" ON "event_types" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "event_invitations_user_id" ON "event_invitations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_invitations_invited_by" ON "event_invitations" USING btree ("invited_by","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "event_invitations_event_user" ON "event_invitations" USING btree ("event_id","user_id") WHERE "event_invitations"."user_id" IS NOT NULL AND "event_invitations"."withdrawn_at" IS NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_event_type_id_event_types_id_fk" FOREIGN KEY ("event_type_id") REFERENCES "public"."event_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_copied_from_id_events_id_fk" FOREIGN KEY ("copied_from_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_event_type_id" ON "events" USING btree ("event_type_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_visibility" CHECK ("events"."visibility" IN ('public', 'invite'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_coordinates" CHECK (("events"."latitude" IS NULL) = ("events"."longitude" IS NULL)
        AND ("events"."latitude" IS NULL OR "events"."latitude" BETWEEN -90 AND 90)
        AND ("events"."longitude" IS NULL OR "events"."longitude" BETWEEN -180 AND 180));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_country_code" CHECK ("events"."country_code" ~ '^[A-Z]{2}$');--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_status" CHECK ("events"."status" IN ('draft', 'planned', 'open', 'staffed', 'completed', 'cancelled'));--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_event_invitations" CHECK ("organization_settings"."event_invitations_per_week" BETWEEN 0 AND 1000);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_invite_age" CHECK ("organization_settings"."invite_min_account_days" BETWEEN 0 AND 365);--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_mobile_no_point" CHECK (NOT "stations"."is_mobile" OR "stations"."latitude" IS NULL);