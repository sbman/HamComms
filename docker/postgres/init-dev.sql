-- Runs once, when the development database volume is first created.
-- The app connects as raceorg_app, which only gets the privileges that
-- `pnpm db:migrate` grants it (TR-4.11). Migrations run as the owner, raceorg.
CREATE ROLE raceorg_app LOGIN PASSWORD 'raceorg_app_dev';
