CREATE TABLE "race_frequencies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"race_id" uuid NOT NULL,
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
	CONSTRAINT "race_frequencies_priority" CHECK ("race_frequencies"."priority" IN ('primary', 'secondary', 'backup', 'other')),
	CONSTRAINT "race_frequencies_kind" CHECK ("race_frequencies"."kind" IN ('simplex', 'repeater')),
	CONSTRAINT "race_frequencies_mode" CHECK ("race_frequencies"."mode" IN ('fm', 'nfm', 'am', 'usb', 'lsb', 'dmr', 'dstar', 'ysf', 'p25', 'other')),
	CONSTRAINT "race_frequencies_tone_mode" CHECK ("race_frequencies"."tone_mode" IN ('none', 'tone', 'tsql', 'dcs')),
	CONSTRAINT "race_frequencies_positive" CHECK ("race_frequencies"."frequency_hz" > 0),
	CONSTRAINT "race_frequencies_offset" CHECK (("race_frequencies"."kind" = 'simplex' AND "race_frequencies"."offset_hz" IS NULL)
        OR ("race_frequencies"."kind" = 'repeater' AND "race_frequencies"."offset_hz" IS NOT NULL AND "race_frequencies"."offset_hz" <> 0))
);
--> statement-breakpoint
ALTER TABLE "race_frequencies" ADD CONSTRAINT "race_frequencies_race_id_races_id_fk" FOREIGN KEY ("race_id") REFERENCES "public"."races"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "race_frequencies_race_id" ON "race_frequencies" USING btree ("race_id");