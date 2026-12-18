CREATE TABLE "email_month_counts" (
	"month" text PRIMARY KEY NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_warnings" (
	"figure" text NOT NULL,
	"month" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_warnings_figure_month_pk" PRIMARY KEY("figure","month")
);
--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "limit_database_gb" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "limit_storage_gb" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "limit_emails_per_month" integer;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "limit_class_a_ops" integer DEFAULT 1000000 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "limit_class_b_ops" integer DEFAULT 10000000 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD COLUMN "usage_warn_percent" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_usage_warn" CHECK ("organization_settings"."usage_warn_percent" BETWEEN 50 AND 99);--> statement-breakpoint
ALTER TABLE "organization_settings" ADD CONSTRAINT "organization_settings_limits" CHECK ("organization_settings"."limit_database_gb" > 0 AND "organization_settings"."limit_storage_gb" > 0 AND "organization_settings"."limit_class_a_ops" > 0 AND "organization_settings"."limit_class_b_ops" > 0 AND ("organization_settings"."limit_emails_per_month" IS NULL OR "organization_settings"."limit_emails_per_month" > 0));