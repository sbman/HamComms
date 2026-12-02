CREATE TABLE "organization_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"organization_name" text DEFAULT 'RaceOrg' NOT NULL,
	"default_time_zone" text DEFAULT 'UTC' NOT NULL,
	"tshirt_sizes" text[] DEFAULT ARRAY['XS','S','M','L','XL','2XL','3XL']::text[] NOT NULL,
	"invitation_expiry_days" integer DEFAULT 7 NOT NULL,
	"session_inactivity_minutes" integer DEFAULT 30 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_settings_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "organization_settings_singleton" CHECK ("organization_settings"."singleton"),
	CONSTRAINT "organization_settings_invitation_expiry" CHECK ("organization_settings"."invitation_expiry_days" BETWEEN 1 AND 90),
	CONSTRAINT "organization_settings_session_inactivity" CHECK ("organization_settings"."session_inactivity_minutes" BETWEEN 5 AND 1440)
);
