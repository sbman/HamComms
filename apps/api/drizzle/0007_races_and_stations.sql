CREATE TABLE "files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"race_id" uuid,
	"uploaded_by" uuid,
	"original_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storageKey_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "race_contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"race_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"notes" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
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
	"race_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"location" text,
	"latitude" double precision,
	"longitude" double precision,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"slots" integer NOT NULL,
	"notes" text,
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
ALTER TABLE "races" ADD COLUMN "venue" text;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "tracking_system" text;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "documentation" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "races" ADD COLUMN "guidelines" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "race_contacts" ADD CONSTRAINT "race_contacts_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "race_contacts" ADD CONSTRAINT "race_contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_gear" ADD CONSTRAINT "station_gear_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_gear" ADD CONSTRAINT "station_gear_category_id_gear_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."gear_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_race_id" ON "files" USING btree ("race_id");--> statement-breakpoint
CREATE INDEX "race_contacts_race_id" ON "race_contacts" USING btree ("race_id");--> statement-breakpoint
CREATE INDEX "station_gear_station_id" ON "station_gear" USING btree ("station_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stations_race_number_unique" ON "stations" USING btree ("race_id","number");