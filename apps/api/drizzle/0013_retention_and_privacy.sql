CREATE TABLE "member_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reporter_id" uuid,
	"subject_type" text NOT NULL,
	"subject_id" uuid,
	"subject_label" text NOT NULL,
	"explanation" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_reports_subject" CHECK ("member_reports"."subject_type" IN ('event', 'group', 'member'))
);
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_operator_callsign";--> statement-breakpoint
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "closure_notice_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "removal_notice_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "removal_exempt_reason" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "removal_exempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "archive_after_months" integer DEFAULT 12 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "remove_after_years" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "dormant_after_years" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "audit_keep_years" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "retention_notice_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "history_entries" ADD COLUMN "event_type_name" text;--> statement-breakpoint
ALTER TABLE "history_entries" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "history_entries" ADD COLUMN "self_reported" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "member_reports" ADD CONSTRAINT "member_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_reports" ADD CONSTRAINT "member_reports_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_reports_open" ON "member_reports" USING btree ("resolved_at");--> statement-breakpoint
CREATE INDEX "audit_log_event_id" ON "audit_log" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "audit_log_group_id" ON "audit_log" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_operator_callsign" CHECK ("users"."kind" = 'organizer' OR "users"."callsign" IS NOT NULL OR "users"."closed_at" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_archive_months" CHECK ("organization_settings"."archive_after_months" BETWEEN 1 AND 120);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_remove_years" CHECK ("organization_settings"."remove_after_years" BETWEEN 1 AND 50);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_dormant_years" CHECK ("organization_settings"."dormant_after_years" BETWEEN 1 AND 50);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_audit_years" CHECK ("organization_settings"."audit_keep_years" BETWEEN 1 AND 50);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_notice_days" CHECK ("organization_settings"."retention_notice_days" BETWEEN 7 AND 365);--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind" CHECK ("agreements"."kind" IN ('event_admin', 'terms', 'privacy'));