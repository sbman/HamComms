CREATE TABLE "email_change_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"old_email" text NOT NULL,
	"new_email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_change_tokens_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "event_roles" (
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_roles_user_id_event_id_role_pk" PRIMARY KEY("user_id","event_id","role"),
	CONSTRAINT "event_roles_role" CHECK ("event_roles"."role" IN ('coordinator', 'organizer'))
);
--> statement-breakpoint
CREATE TABLE "invitation_events" (
	"invitation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	CONSTRAINT "invitation_events_invitation_id_event_id_pk" PRIMARY KEY("invitation_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_user_id" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_tokenHash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitations_role" CHECK ("invitations"."role" IN ('operator', 'organizer', 'administrator'))
);
--> statement-breakpoint
CREATE TABLE "mfa_challenges" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"webauthn_challenge" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mfa_recovery_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "security_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"credential_id" text NOT NULL,
	"public_key" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"transports" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "security_keys_credentialId_unique" UNIQUE("credential_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"csrf_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"preview_role" text,
	"preview_data" text,
	"preview_event_id" uuid,
	"webauthn_challenge" text,
	"webauthn_challenge_expires_at" timestamp with time zone,
	CONSTRAINT "sessions_preview" CHECK (("sessions"."preview_role" IS NULL AND "sessions"."preview_data" IS NULL AND "sessions"."preview_event_id" IS NULL) OR ("sessions"."preview_role" IN ('operator', 'coordinator', 'organizer', 'admin') AND "sessions"."preview_data" IN ('live', 'sample')))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"kind" text NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"full_name" text NOT NULL,
	"callsign" text,
	"mobile_phone" text,
	"contact_sharing" boolean DEFAULT false NOT NULL,
	"secondary_phone" text,
	"mailing_address" text,
	"tshirt_size" text,
	"license_class" text,
	"emergency_contact_name" text,
	"emergency_contact_phone" text,
	"theme_preference" text DEFAULT 'system' NOT NULL,
	"deactivated_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"failed_login_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"password_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"totp_secret" text,
	"totp_pending_secret" text,
	"totp_enabled_at" timestamp with time zone,
	"totp_last_step" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_kind" CHECK ("users"."kind" IN ('operator', 'organizer')),
	CONSTRAINT "users_operator_callsign" CHECK ("users"."kind" = 'organizer' OR "users"."callsign" IS NOT NULL),
	CONSTRAINT "users_callsign_upper" CHECK ("users"."callsign" = upper("users"."callsign")),
	CONSTRAINT "users_admin_is_operator" CHECK (NOT "users"."is_admin" OR "users"."kind" = 'operator'),
	CONSTRAINT "users_theme" CHECK ("users"."theme_preference" IN ('system', 'dark', 'light'))
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"time_zone" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"venue" text,
	"tracking_method" text,
	"documentation" text DEFAULT '' NOT NULL,
	"guidelines" text DEFAULT '' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_dates" CHECK ("events"."end_date" >= "events"."start_date"),
	CONSTRAINT "events_status" CHECK ("events"."status" IN ('planned', 'open', 'staffed', 'completed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "organization_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"organization_name" text DEFAULT 'HamComms' NOT NULL,
	"default_time_zone" text DEFAULT 'UTC' NOT NULL,
	"tshirt_sizes" text[] DEFAULT ARRAY['XS','S','M','L','XL','2XL','3XL']::text[] NOT NULL,
	"invitation_expiry_days" integer DEFAULT 7 NOT NULL,
	"session_inactivity_minutes" integer DEFAULT 30 NOT NULL,
	"report_edit_days" integer DEFAULT 14 NOT NULL,
	"logo_key" text,
	"logo_content_type" text,
	"require_admin_mfa" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_settings_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "organization_settings_singleton" CHECK ("organization_settings"."singleton"),
	CONSTRAINT "organization_settings_invitation_expiry" CHECK ("organization_settings"."invitation_expiry_days" BETWEEN 1 AND 90),
	CONSTRAINT "organization_settings_report_edit_days" CHECK ("organization_settings"."report_edit_days" BETWEEN 1 AND 365),
	CONSTRAINT "organization_settings_session_inactivity" CHECK ("organization_settings"."session_inactivity_minutes" BETWEEN 5 AND 1440)
);
--> statement-breakpoint
CREATE TABLE "gear_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"icon" text,
	"is_radio" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gear_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"description" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"band_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"bands" text,
	"modes" text[] DEFAULT '{}'::text[] NOT NULL,
	"power_watts" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gear_items_quantity" CHECK ("gear_items"."quantity" BETWEEN 1 AND 99),
	CONSTRAINT "gear_items_power" CHECK ("gear_items"."power_watts" IS NULL OR "gear_items"."power_watts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "event_contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"notes" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_frequencies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text,
	"priority" text NOT NULL,
	"kind" text NOT NULL,
	"mode" text NOT NULL,
	"frequency_hz" bigint NOT NULL,
	"offset_hz" bigint,
	"tone_mode" text DEFAULT 'none' NOT NULL,
	"ctcss" text,
	"dcs_code" text,
	"callsign" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_frequencies_priority" CHECK ("event_frequencies"."priority" IN ('primary', 'secondary', 'backup', 'other')),
	CONSTRAINT "event_frequencies_kind" CHECK ("event_frequencies"."kind" IN ('simplex', 'repeater')),
	CONSTRAINT "event_frequencies_mode" CHECK ("event_frequencies"."mode" IN ('fm', 'nfm', 'am', 'usb', 'lsb', 'dmr', 'dstar', 'ysf', 'p25', 'other')),
	CONSTRAINT "event_frequencies_tone_mode" CHECK ("event_frequencies"."tone_mode" IN ('none', 'tone', 'tsql', 'dcs')),
	CONSTRAINT "event_frequencies_positive" CHECK ("event_frequencies"."frequency_hz" > 0),
	CONSTRAINT "event_frequencies_offset" CHECK (("event_frequencies"."kind" = 'simplex' AND "event_frequencies"."offset_hz" IS NULL)
        OR ("event_frequencies"."kind" = 'repeater' AND "event_frequencies"."offset_hz" IS NOT NULL AND "event_frequencies"."offset_hz" <> 0))
);
--> statement-breakpoint
CREATE TABLE "files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid,
	"uploaded_by" uuid,
	"original_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"storage_key" text NOT NULL,
	"report_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storageKey_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "station_gear" (
	"id" uuid PRIMARY KEY NOT NULL,
	"station_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"notes" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "station_gear_quantity" CHECK ("station_gear"."quantity" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE "stations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"location" text,
	"latitude" double precision,
	"longitude" double precision,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"slots" integer NOT NULL,
	"notes" text,
	"is_net_control" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stations_closes_after_opens" CHECK ("stations"."closes_at" > "stations"."opens_at"),
	CONSTRAINT "stations_slots" CHECK ("stations"."slots" BETWEEN 1 AND 50),
	CONSTRAINT "stations_number" CHECK ("stations"."number" >= 0),
	CONSTRAINT "stations_coordinates" CHECK (("stations"."latitude" IS NULL) = ("stations"."longitude" IS NULL)
        AND ("stations"."latitude" IS NULL OR "stations"."latitude" BETWEEN -90 AND 90)
        AND ("stations"."longitude" IS NULL OR "stations"."longitude" BETWEEN -180 AND 180))
);
--> statement-breakpoint
CREATE TABLE "event_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"availability" text NOT NULL,
	"any_station" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"available_from" timestamp with time zone,
	"available_until" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_requests_availability" CHECK ("event_requests"."availability" IN ('available', 'maybe', 'not_available')),
	CONSTRAINT "event_requests_status" CHECK ("event_requests"."status" IN ('pending', 'assigned', 'not_assigned', 'withdrawn')),
	CONSTRAINT "event_requests_window" CHECK (("event_requests"."available_from" IS NULL) = ("event_requests"."available_until" IS NULL)
        AND ("event_requests"."available_from" IS NULL OR "event_requests"."available_until" > "event_requests"."available_from"))
);
--> statement-breakpoint
CREATE TABLE "request_gear" (
	"request_id" uuid NOT NULL,
	"gear_item_id" uuid NOT NULL,
	CONSTRAINT "request_gear_request_id_gear_item_id_pk" PRIMARY KEY("request_id","gear_item_id")
);
--> statement-breakpoint
CREATE TABLE "request_stations" (
	"request_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	CONSTRAINT "request_stations_request_id_station_id_pk" PRIMARY KEY("request_id","station_id"),
	CONSTRAINT "request_stations_rank_unique" UNIQUE("request_id","rank")
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"attendance" text,
	"assigned_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignments_shift" CHECK ("assignments"."ends_at" > "assignments"."starts_at"),
	CONSTRAINT "assignments_attendance" CHECK ("assignments"."attendance" IN ('worked', 'no_show'))
);
--> statement-breakpoint
CREATE TABLE "history_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"event_name" text NOT NULL,
	"event_date" date NOT NULL,
	"station_name" text,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"station_id" uuid,
	"station_label" text,
	"author_id" uuid,
	"went_well" text,
	"issues" text,
	"recommendations" text,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('english', coalesce(station_label, '') || ' ' || coalesce(went_well, '') || ' ' || coalesce(issues, '') || ' ' || coalesce(recommendations, ''))) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "reports_event_station_author_unique" UNIQUE NULLS NOT DISTINCT("event_id","station_id","author_id")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid,
	"actor_label" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"label" text NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_change_tokens" ADD CONSTRAINT "email_change_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_roles" ADD CONSTRAINT "event_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_roles" ADD CONSTRAINT "event_roles_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_events" ADD CONSTRAINT "invitation_events_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_events" ADD CONSTRAINT "invitation_events_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_user_id_users_id_fk" FOREIGN KEY ("accepted_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mfa_challenges" ADD CONSTRAINT "mfa_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_keys" ADD CONSTRAINT "security_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gear_items" ADD CONSTRAINT "gear_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gear_items" ADD CONSTRAINT "gear_items_category_id_gear_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."gear_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_contacts" ADD CONSTRAINT "event_contacts_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_contacts" ADD CONSTRAINT "event_contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_frequencies" ADD CONSTRAINT "event_frequencies_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_gear" ADD CONSTRAINT "station_gear_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_gear" ADD CONSTRAINT "station_gear_category_id_gear_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."gear_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_requests" ADD CONSTRAINT "event_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_gear" ADD CONSTRAINT "request_gear_request_id_event_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."event_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_gear" ADD CONSTRAINT "request_gear_gear_item_id_gear_items_id_fk" FOREIGN KEY ("gear_item_id") REFERENCES "public"."gear_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_stations" ADD CONSTRAINT "request_stations_request_id_event_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."event_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_stations" ADD CONSTRAINT "request_stations_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_entries" ADD CONSTRAINT "history_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_entries" ADD CONSTRAINT "history_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_change_tokens_user_id" ON "email_change_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "event_roles_event_id" ON "event_roles" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_open_email_unique" ON "invitations" USING btree (lower("email")) WHERE "invitations"."accepted_at" IS NULL AND "invitations"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "mfa_challenges_user_id" ON "mfa_challenges" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mfa_recovery_codes_user_id" ON "mfa_recovery_codes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "security_keys_user_id" ON "security_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_callsign_unique" ON "users" USING btree ("callsign");--> statement-breakpoint
CREATE UNIQUE INDEX "gear_categories_name_unique" ON "gear_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "gear_items_user_id" ON "gear_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "gear_items_category_id" ON "gear_items" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "event_contacts_event_id" ON "event_contacts" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_frequencies_event_id" ON "event_frequencies" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "files_event_id" ON "files" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "files_report_id" ON "files" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "station_gear_station_id" ON "station_gear" USING btree ("station_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stations_one_net_control" ON "stations" USING btree ("event_id") WHERE "stations"."is_net_control";--> statement-breakpoint
CREATE UNIQUE INDEX "stations_event_number_unique" ON "stations" USING btree ("event_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "event_requests_event_user_unique" ON "event_requests" USING btree ("event_id","user_id");--> statement-breakpoint
CREATE INDEX "event_requests_user_id" ON "event_requests" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_station_user_unique" ON "assignments" USING btree ("station_id","user_id");--> statement-breakpoint
CREATE INDEX "assignments_event_id" ON "assignments" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "assignments_user_id" ON "assignments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "history_entries_user_id" ON "history_entries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reports_event_id" ON "reports" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "reports_author_id" ON "reports" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "reports_search" ON "reports" USING gin ("search");--> statement-breakpoint
CREATE INDEX "audit_log_created_at" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_log_entity" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_actor_id" ON "audit_log" USING btree ("actor_id");