-- Default gear categories (FR-8.2), each with an icon from the gear icon set
-- (Style Guide §5.2). Radio categories show bands, modes and power output (FR-8.3).
-- Administrators can rename, reorder, add and retire them (FR-8.6).
INSERT INTO "gear_categories" ("id", "name", "icon", "is_radio", "sort_order") VALUES
  (gen_random_uuid(), 'Handheld radio', 'handy-talkie', true, 10),
  (gen_random_uuid(), 'VHF/UHF mobile radio', 'mobile-rig', true, 20),
  (gen_random_uuid(), 'HF radio', 'base-station-rig', true, 30),
  (gen_random_uuid(), 'GMRS repeater', 'gmrs-repeater', true, 35),
  (gen_random_uuid(), 'Antenna', 'vertical-antenna', false, 40),
  (gen_random_uuid(), 'Directional antenna', 'yagi-antenna', false, 50),
  (gen_random_uuid(), 'Mast / tripod', 'mast-tripod', false, 60),
  (gen_random_uuid(), 'Coax / feedline', 'coax', false, 70),
  (gen_random_uuid(), 'Power supply', 'power-supply', false, 80),
  (gen_random_uuid(), 'Battery', 'battery', false, 90),
  (gen_random_uuid(), 'Solar panel', 'solar-panel', false, 100),
  (gen_random_uuid(), 'Generator', 'generator', false, 110),
  (gen_random_uuid(), 'Computer', 'laptop', false, 120),
  (gen_random_uuid(), 'Headset / audio', 'headset', false, 130),
  (gen_random_uuid(), 'Tent / shelter', 'canopy', false, 140),
  (gen_random_uuid(), 'Table', 'portable-table', false, 150),
  (gen_random_uuid(), 'First aid kit', 'first-aid-kit', false, 165),
  (gen_random_uuid(), 'Chair', 'folding-chair', false, 160),
  (gen_random_uuid(), 'Other', NULL, false, 170)
ON CONFLICT DO NOTHING;
