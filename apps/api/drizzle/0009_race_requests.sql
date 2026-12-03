CREATE TABLE "race_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"race_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"availability" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"available_from" timestamp with time zone,
	"available_until" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "race_requests_availability" CHECK ("race_requests"."availability" IN ('available', 'maybe', 'not_available')),
	CONSTRAINT "race_requests_status" CHECK ("race_requests"."status" IN ('pending', 'assigned', 'not_assigned', 'withdrawn')),
	CONSTRAINT "race_requests_window" CHECK (("race_requests"."available_from" IS NULL) = ("race_requests"."available_until" IS NULL)
        AND ("race_requests"."available_from" IS NULL OR "race_requests"."available_until" > "race_requests"."available_from"))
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
ALTER TABLE "race_requests" ADD CONSTRAINT "race_requests_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "race_requests" ADD CONSTRAINT "race_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_gear" ADD CONSTRAINT "request_gear_request_id_race_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."race_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_gear" ADD CONSTRAINT "request_gear_gear_item_id_gear_items_id_fk" FOREIGN KEY ("gear_item_id") REFERENCES "public"."gear_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_stations" ADD CONSTRAINT "request_stations_request_id_race_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."race_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_stations" ADD CONSTRAINT "request_stations_station_id_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "race_requests_race_user_unique" ON "race_requests" USING btree ("race_id","user_id");--> statement-breakpoint
CREATE INDEX "race_requests_user_id" ON "race_requests" USING btree ("user_id");