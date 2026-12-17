CREATE TABLE "agreement_acceptances" (
	"user_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreement_acceptances_user_id_agreement_id_pk" PRIMARY KEY("user_id","agreement_id")
);
--> statement-breakpoint
CREATE TABLE "agreements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	CONSTRAINT "agreements_kind" CHECK ("agreements"."kind" IN ('event_admin')),
	CONSTRAINT "agreements_version" CHECK ("agreements"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "event_transfers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"offered_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_transfers_eventId_unique" UNIQUE("event_id")
);
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_preview";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_event_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "suspension_reason" text;--> statement-breakpoint
ALTER TABLE "agreement_acceptances" ADD CONSTRAINT "agreement_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_acceptances" ADD CONSTRAINT "agreement_acceptances_agreement_id_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."agreements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_transfers" ADD CONSTRAINT "event_transfers_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_transfers" ADD CONSTRAINT "event_transfers_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_transfers" ADD CONSTRAINT "event_transfers_offered_by_users_id_fk" FOREIGN KEY ("offered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_kind_version" ON "agreements" USING btree ("kind","version");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_owner_id" ON "events" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "organization_settings" DROP COLUMN "require_admin_mfa";--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_preview" CHECK (("sessions"."preview_role" IS NULL AND "sessions"."preview_data" IS NULL AND "sessions"."preview_event_id" IS NULL) OR ("sessions"."preview_role" IN ('operator', 'coordinator', 'organizer', 'eventadmin', 'admin') AND "sessions"."preview_data" IN ('live', 'sample')));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_event_admin_is_operator" CHECK (NOT "users"."is_event_admin" OR "users"."kind" = 'operator');--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_suspension" CHECK (("events"."suspended_at" IS NULL) = ("events"."suspension_reason" IS NULL));