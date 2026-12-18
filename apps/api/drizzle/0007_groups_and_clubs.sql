CREATE TABLE "club_applications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"kind" text DEFAULT 'new' NOT NULL,
	"applicant_id" uuid,
	"club_name" text NOT NULL,
	"club_callsign" text,
	"website" text,
	"country_code" text,
	"region_name" text,
	"county" text,
	"representative_name" text NOT NULL,
	"representative_role" text NOT NULL,
	"representative_email" text,
	"representative_phone" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"verification_method" text,
	"verification_notes" text,
	"confirmation_email" text,
	"confirmation_token_hash" text,
	"confirmation_sent_at" timestamp with time zone,
	"confirmation_answer" text,
	"confirmation_answered_at" timestamp with time zone,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_applications_confirmationTokenHash_unique" UNIQUE("confirmation_token_hash"),
	CONSTRAINT "club_applications_kind" CHECK ("club_applications"."kind" IN ('new', 'change')),
	CONSTRAINT "club_applications_status" CHECK ("club_applications"."status" IN ('pending', 'approved', 'declined', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "group_members" (
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"notify_events" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_members_group_id_user_id_pk" PRIMARY KEY("group_id","user_id"),
	CONSTRAINT "group_members_role" CHECK ("group_members"."role" IN ('member', 'manager')),
	CONSTRAINT "group_members_status" CHECK ("group_members"."status" IN ('active', 'pending', 'invited')),
	CONSTRAINT "group_members_manager_active" CHECK ("group_members"."role" = 'member' OR "group_members"."status" = 'active')
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'team' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"country_code" text,
	"region_name" text,
	"county" text,
	"website" text,
	"contact_email" text,
	"club_callsign" text,
	"join_policy" text DEFAULT 'approval' NOT NULL,
	"logo_key" text,
	"logo_content_type" text,
	"verified_at" timestamp with time zone,
	"verified_by" uuid,
	"suspended_at" timestamp with time zone,
	"suspension_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_kind" CHECK ("groups"."kind" IN ('team', 'club')),
	CONSTRAINT "groups_join_policy" CHECK ("groups"."join_policy" IN ('open', 'approval')),
	CONSTRAINT "groups_club_verified" CHECK (("groups"."kind" = 'club') = ("groups"."verified_at" IS NOT NULL)),
	CONSTRAINT "groups_callsign_upper" CHECK ("groups"."club_callsign" = upper("groups"."club_callsign")),
	CONSTRAINT "groups_suspension" CHECK (("groups"."suspended_at" IS NULL) = ("groups"."suspension_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_visibility";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "group_contact_sharing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "visible_group_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "reports_shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "owner_group_id" uuid;--> statement-breakpoint
ALTER TABLE "club_applications" ADD CONSTRAINT "club_applications_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_applications" ADD CONSTRAINT "club_applications_applicant_id_users_id_fk" FOREIGN KEY ("applicant_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_applications" ADD CONSTRAINT "club_applications_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "club_applications_group_id" ON "club_applications" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "club_applications_one_pending" ON "club_applications" USING btree ("group_id") WHERE "club_applications"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "group_members_user_id" ON "group_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "groups_club_name_unique" ON "groups" USING btree (lower("name")) WHERE "groups"."kind" = 'club';--> statement-breakpoint
CREATE UNIQUE INDEX "groups_club_callsign_unique" ON "groups" USING btree ("club_callsign") WHERE "groups"."kind" = 'club' AND "groups"."club_callsign" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_visible_group_id_groups_id_fk" FOREIGN KEY ("visible_group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_owner_group_id_groups_id_fk" FOREIGN KEY ("owner_group_id") REFERENCES "public"."groups"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_owner_group_id" ON "events" USING btree ("owner_group_id");--> statement-breakpoint
CREATE INDEX "events_visible_group_id" ON "events" USING btree ("visible_group_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_visible_group" CHECK (("events"."visibility" = 'group') = ("events"."visible_group_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_one_owner" CHECK ("events"."owner_id" IS NULL OR "events"."owner_group_id" IS NULL);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_visibility" CHECK ("events"."visibility" IN ('public', 'invite', 'group'));