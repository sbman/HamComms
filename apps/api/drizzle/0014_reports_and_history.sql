CREATE TABLE "history_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"race_name" text NOT NULL,
	"race_date" date NOT NULL,
	"station_name" text,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"race_id" uuid NOT NULL,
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
	CONSTRAINT "reports_race_station_author_unique" UNIQUE NULLS NOT DISTINCT("race_id","station_id","author_id")
);
--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "report_edit_days" integer DEFAULT 14 NOT NULL;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "report_id" uuid;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "attendance" text;--> statement-breakpoint
ALTER TABLE "history_entries" ADD CONSTRAINT "history_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_entries" ADD CONSTRAINT "history_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "history_entries_user_id" ON "history_entries" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reports_race_id" ON "reports" USING btree ("race_id");--> statement-breakpoint
CREATE INDEX "reports_author_id" ON "reports" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "reports_search" ON "reports" USING gin ("search");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_report_id" ON "files" USING btree ("report_id");--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_report_edit_days" CHECK ("organization_settings"."report_edit_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_attendance" CHECK ("assignments"."attendance" IN ('worked', 'no_show'));