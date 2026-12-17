-- Event types (FR-4.13), managed by Administrators afterwards. Existing
-- events become "Other", and then every event must have a type.
INSERT INTO "event_types" ("id", "name", "sort_order") VALUES
  ('99ce710f-3dc9-4df1-9179-4f74eb09d3bd', 'Foot race', 10),
  ('faa35198-6554-43b0-a053-5a363942b6d4', 'Bicycle ride', 20),
  ('39275220-e2ff-4414-8c10-7ca2323d6dbe', 'Triathlon', 30),
  ('062dcbbe-607b-4147-8751-5058fc569d33', 'Parade', 40),
  ('8a2208cf-5d7e-43fb-ba7f-8e5281979490', 'Equestrian endurance ride', 50),
  ('46148737-26b5-4387-be61-a6acefd7ed3f', 'Public-service event', 60),
  ('c7a19137-7916-4282-88c3-a81bd261dc13', 'Emergency exercise', 70),
  ('61254507-2238-4015-84fe-23e8159ed81c', 'Field day', 80),
  ('170ad5eb-ec71-4bc0-aedb-f03c992722aa', 'Other', 90);
--> statement-breakpoint
UPDATE "events" SET "event_type_id" = (SELECT "id" FROM "event_types" WHERE "name" = 'Other')
WHERE "event_type_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "event_type_id" SET NOT NULL;
