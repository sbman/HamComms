-- Default gear categories (FR-8.2), each with an icon from the gear icon set
-- (Style Guide §5.2). Administrators can rename, reorder, add and retire them (FR-8.6).
INSERT INTO "gear_categories" ("id", "name", "icon", "sort_order") VALUES
  (gen_random_uuid(), 'Handheld radio', 'handy-talkie', 10),
  (gen_random_uuid(), 'VHF/UHF mobile radio', 'mobile-rig', 20),
  (gen_random_uuid(), 'HF radio', 'base-station-rig', 30),
  (gen_random_uuid(), 'Antenna', 'vertical-antenna', 40),
  (gen_random_uuid(), 'Directional antenna', 'yagi-antenna', 50),
  (gen_random_uuid(), 'Mast / tripod', 'mast-tripod', 60),
  (gen_random_uuid(), 'Coax / feedline', 'coax', 70),
  (gen_random_uuid(), 'Power supply', 'power-supply', 80),
  (gen_random_uuid(), 'Battery', 'battery', 90),
  (gen_random_uuid(), 'Solar panel', 'solar-panel', 100),
  (gen_random_uuid(), 'Generator', 'generator', 110),
  (gen_random_uuid(), 'Computer', 'laptop', 120),
  (gen_random_uuid(), 'Headset / audio', 'headset', 130),
  (gen_random_uuid(), 'Tent / shelter', 'canopy', 140),
  (gen_random_uuid(), 'Table', 'portable-table', 150),
  (gen_random_uuid(), 'Chair', 'folding-chair', 160),
  (gen_random_uuid(), 'Other', NULL, 170)
ON CONFLICT DO NOTHING;
