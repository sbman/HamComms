-- Radio categories show bands, modes and power output (FR-8.3).
UPDATE "gear_categories" SET "is_radio" = true
WHERE lower("name") IN ('handheld radio', 'vhf/uhf mobile radio', 'hf radio');
--> statement-breakpoint
-- New categories: GMRS repeater (a radio) and first aid kit.
INSERT INTO "gear_categories" ("id", "name", "icon", "is_radio", "sort_order") VALUES
  (gen_random_uuid(), 'GMRS repeater', 'gmrs-repeater', true, 35),
  (gen_random_uuid(), 'First aid kit', 'first-aid-kit', false, 165)
ON CONFLICT DO NOTHING;
