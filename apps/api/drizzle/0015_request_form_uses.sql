CREATE TABLE "request_form_uses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "request_form_uses_email_hash" ON "request_form_uses" USING btree ("email_hash","created_at");