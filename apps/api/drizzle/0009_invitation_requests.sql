CREATE TABLE "fcc_licences" (
	"callsign" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"expires_on" date,
	"first_name" text,
	"last_name" text,
	"entity_name" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"callsign" text NOT NULL,
	"email" text NOT NULL,
	"country_code" text NOT NULL,
	"voucher_callsign" text,
	"note" text,
	"status" text DEFAULT 'unconfirmed' NOT NULL,
	"confirm_token_hash" text,
	"confirmed_at" timestamp with time zone,
	"licence_source" text,
	"licence_result" text,
	"licence_name" text,
	"voucher_id" uuid,
	"voucher_asked_at" timestamp with time zone,
	"voucher_answer" text,
	"voucher_answered_at" timestamp with time zone,
	"approval_method" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"invitation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_requests_confirmTokenHash_unique" UNIQUE("confirm_token_hash"),
	CONSTRAINT "invitation_requests_status" CHECK ("invitation_requests"."status" IN ('unconfirmed', 'checking', 'vouching', 'review', 'approved', 'declined')),
	CONSTRAINT "invitation_requests_callsign_upper" CHECK ("invitation_requests"."callsign" = upper("invitation_requests"."callsign"))
);
--> statement-breakpoint
ALTER TABLE "agreements" DROP CONSTRAINT "agreements_kind";--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "approval_method" text;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "invitations" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "approval_method" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "member_invitations_per_week" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "licence_check_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "voucher_response_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "request_retry_days" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "request_retention_days" integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation_requests" ADD CONSTRAINT "invitation_requests_voucher_id_users_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_requests" ADD CONSTRAINT "invitation_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_requests" ADD CONSTRAINT "invitation_requests_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_requests_email" ON "invitation_requests" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "invitation_requests_status" ON "invitation_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "invitation_requests_voucher_id" ON "invitation_requests" USING btree ("voucher_id");--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_member_invitations" CHECK ("organization_settings"."member_invitations_per_week" BETWEEN 0 AND 1000);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_voucher_days" CHECK ("organization_settings"."voucher_response_days" BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_retry_days" CHECK ("organization_settings"."request_retry_days" BETWEEN 0 AND 365);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_retention_days" CHECK ("organization_settings"."request_retention_days" BETWEEN 7 AND 3650);--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_kind" CHECK ("agreements"."kind" IN ('event_admin', 'terms'));