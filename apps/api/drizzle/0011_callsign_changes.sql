CREATE TABLE "callsign_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"old_callsign" text NOT NULL,
	"new_callsign" text NOT NULL,
	"changed_by" uuid,
	"licence_source" text,
	"licence_result" text,
	"licence_name" text,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "callsign_changes_upper" CHECK ("callsign_changes"."old_callsign" = upper("callsign_changes"."old_callsign") AND "callsign_changes"."new_callsign" = upper("callsign_changes"."new_callsign"))
);
--> statement-breakpoint
ALTER TABLE "callsign_changes" ADD CONSTRAINT "callsign_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callsign_changes" ADD CONSTRAINT "callsign_changes_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "callsign_changes_user_id" ON "callsign_changes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "callsign_changes_old_callsign" ON "callsign_changes" USING btree ("old_callsign");