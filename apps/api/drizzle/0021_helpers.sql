CREATE TABLE "helper_gear" (
	"id" uuid PRIMARY KEY NOT NULL,
	"helper_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"description" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "helper_gear_quantity" CHECK ("helper_gear"."quantity" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE "helper_matches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"helper_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"decision" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "helper_matches_decision" CHECK ("helper_matches"."decision" IN ('confirmed', 'declined'))
);
--> statement-breakpoint
CREATE TABLE "helpers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid,
	"full_name" text NOT NULL,
	"callsign" text,
	"mobile_phone" text,
	"notes" text,
	"created_by" uuid,
	"removed_at" timestamp with time zone,
	"merged_into_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "full_name" text;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "callsign" text;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "helper_id" uuid;--> statement-breakpoint
ALTER TABLE "helper_gear" ADD CONSTRAINT "helper_gear_helper_id_helpers_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."helpers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helper_gear" ADD CONSTRAINT "helper_gear_category_id_gear_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."gear_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helper_matches" ADD CONSTRAINT "helper_matches_helper_id_helpers_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."helpers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helper_matches" ADD CONSTRAINT "helper_matches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helper_matches" ADD CONSTRAINT "helper_matches_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helpers" ADD CONSTRAINT "helpers_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helpers" ADD CONSTRAINT "helpers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "helpers" ADD CONSTRAINT "helpers_merged_into_user_id_users_id_fk" FOREIGN KEY ("merged_into_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "helper_gear_helper_id" ON "helper_gear" USING btree ("helper_id");--> statement-breakpoint
CREATE UNIQUE INDEX "helper_matches_helper_user_unique" ON "helper_matches" USING btree ("helper_id","user_id");--> statement-breakpoint
CREATE INDEX "helpers_group_id" ON "helpers" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "helpers_active_callsign_unique" ON "helpers" USING btree ("callsign") WHERE "helpers"."removed_at" IS NULL AND "helpers"."callsign" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_helper_id_helpers_id_fk" FOREIGN KEY ("helper_id") REFERENCES "public"."helpers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_station_helper_unique" ON "assignments" USING btree ("station_id","helper_id");--> statement-breakpoint
CREATE INDEX "assignments_helper_id" ON "assignments" USING btree ("helper_id");--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_person" CHECK (("assignments"."user_id" IS NULL) <> ("assignments"."helper_id" IS NULL));