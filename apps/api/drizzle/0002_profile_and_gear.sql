CREATE TABLE "gear_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"icon" text,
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
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"bands" text,
	"modes" text[] DEFAULT '{}'::text[] NOT NULL,
	"power_watts" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gear_items_quantity" CHECK ("gear_items"."quantity" BETWEEN 1 AND 99),
	CONSTRAINT "gear_items_power" CHECK ("gear_items"."power_watts" IS NULL OR "gear_items"."power_watts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "secondary_phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "mailing_address" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tshirt_size" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "license_class" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "emergency_contact_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "emergency_contact_phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "theme_preference" text DEFAULT 'system' NOT NULL;--> statement-breakpoint
ALTER TABLE "gear_items" ADD CONSTRAINT "gear_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gear_items" ADD CONSTRAINT "gear_items_category_id_gear_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."gear_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "gear_categories_name_unique" ON "gear_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "gear_items_user_id" ON "gear_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "gear_items_category_id" ON "gear_items" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_theme" CHECK ("users"."theme_preference" IN ('system', 'dark', 'light'));