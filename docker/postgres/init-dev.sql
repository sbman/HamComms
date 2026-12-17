-- Runs once, when the development database volume is first created.
-- The app connects as hamcomms_app, which only gets the privileges that
-- `pnpm db:migrate` grants it (TR-4.11). Migrations run as the owner, hamcomms.
CREATE ROLE hamcomms_app LOGIN PASSWORD 'hamcomms_app_dev';
