# RaceOrg — Implementation Plan (Version 1, archived)

**Version:** 0.1 (Living document)
**Started:** 2026-12-01
**Archived:** 2026-12-16. Version 1 (RaceOrg) is tagged `v1.0.0`; this plan is kept as a record. The current plan is [ImplementationPlan.md](../ImplementationPlan.md). Links to other documents point at their version 2 forms.

This plan breaks the RaceOrg build into phases. Each phase ends with working, tested software and a commit. It is a living document: tick tasks off as they're finished and add notes, decisions and new tasks under each phase as the work goes.

---

## How to Use This Plan

- **One phase at a time.** Phases are ordered so each one builds on the last. A phase is finished when every task is ticked and its exit criteria are met.
- **Commits are made by the project owner** at the end of each phase (see [Phase Workflow](#phase-workflow)). Smaller commits within a phase are fine when the owner wants them.
- **Requirement IDs** (`FR-x.y`, `NFR-x.y`, `TR-x.y`) link each task to the requirement it satisfies. Must-have (M) requirements are in Phases 0–11. Should-have (S) items are marked **(S)** and may slip to the [backlog](#backlog) if time is short. Could-have (C) items start in the backlog.
- **Notes:** each phase has a *Notes* section for details discovered during the work. Project-wide decisions go in the decision log in [CLAUDE.md](../../CLAUDE.md).

### Status Overview

| Phase | Name | Status |
|---|---|---|
| 0 | Project foundation | Complete (`aba2c6d`) |
| 1 | Backend core | Complete (`747fd37`) |
| 2 | Frontend foundation and design system | Complete (`689eddc`) |
| 3 | Authentication, invitations and roles | Complete (`3fd6592`) |
| 4 | Operator profile and gear | Complete (`6a37b8e`) |
| 5 | Races, stations and race roles | Complete (`24a8c50`) |
| 6 | Calendar and requests to work | Complete (`c19fa17`) |
| 7 | Staffing, assignment and coverage screen | Complete (`57a2c44`) |
| 8 | Schedules, printing and export | Complete (`ed6ff2e`) |
| 9 | After-action reports and participation history | Complete (`8a35935`) |
| 10 | Archiving, audit log and data administration | Complete (`c6e9ba8`) |
| 11 | Hardening, and Administrator role preview | Complete (`3342dd6`) |
| 12 | Deployment and go-live | In progress: repository work committed (`2562c19`); test server running; production hosting set-up by the owner |
| 13 | Security keys, self-service email change, password managers and help | In progress: built and tested; release to the test server and the Bitwarden username check by the owner |

Status values: *Not started* · *In progress* · *Complete* (with commit hash).

### Phase Workflow

1. Mark the phase *In progress* in the table above.
2. Work through the tasks, ticking each one when done and tested.
3. Check the exit criteria: type-check, lint and all tests pass (`pnpm check`, once Phase 0 sets it up).
4. Update this plan (tasks, notes, status) and record any decisions in [CLAUDE.md](../../CLAUDE.md).
5. **The owner reviews and commits** with a message such as `Phase 3: Authentication, invitations and roles`. Optionally tag it (`git tag phase-3`).
6. Fill in the commit hash in the status table.

---

## Phase 0 — Project Foundation

**Goal:** an empty but complete project skeleton that anyone can clone, install and run with one command.

**Tasks**
- [x] Initialize git repository on branch `main`, with `.gitignore` and `.gitattributes`
- [x] Add `CLAUDE.md` (project notes and decision log)
- [x] Move the UI asset generator into the repo (`tools/generate_ui_assets.py`)
- [x] Set up the pnpm workspace: `apps/web`, `apps/api`, `packages/shared` (TR-1.3)
- [x] Shared TypeScript configuration with `strict` enabled (TR-1.2)
- [x] ESLint and Prettier configuration, applied to all packages (TR-10.4)
- [x] Root scripts: `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, and `pnpm check` (runs all checks)
- [x] Docker Compose file for development: PostgreSQL 18 and Mailpit (TR-6.4, TR-12.1)
- [x] `.env.example` listing every environment variable, with safe development defaults
- [x] Vitest set up in each package, with one sample test passing (TR-10.1)
- [x] GitHub Actions CI workflow: install, type-check, lint, formatting, test, license check (TR-10.5)
- [x] Dependabot for npm packages, GitHub Actions and Docker images (TR-5.17)
- [x] `README.md`: what RaceOrg is, prerequisites, setup, common commands
- [x] License: AGPL-3.0-or-later, with a dependency license check (`pnpm check:licenses`) (TR-1.7)

**Exit criteria**
- [x] A fresh clone runs `pnpm install && pnpm dev` and starts all services. (Verified locally: web app, API through the proxy, PostgreSQL 18.7 and Mailpit all respond.)
- [x] `pnpm check` passes locally and in CI. (First CI run on `main` passed, 2026-12-02.)

**Notes**
- Versions in use: Node 24, pnpm 12.25, TypeScript 6.0, React 19.3, Vite 8.4, Fastify 5.12, Vitest 5.1, ESLint 10, PostgreSQL 18.7, Mailpit 1.34.
- TypeScript 7 (the new native compiler) is out, but typescript-eslint supports only TypeScript up to 6.0. Move to 7 when typescript-eslint supports it.
- pnpm blocks dependency install scripts by default. Allowed packages are listed under `allowBuilds` in `pnpm-workspace.yaml` (currently only esbuild).
- `packages/shared` exports its TypeScript source directly; the apps compile or bundle it. Production bundling of the API is decided in Phase 1 or 12.
- The API and web app in this phase are placeholders: a health endpoint and a page that displays it. Phases 1 and 2 replace them.
- The license check allows only licenses compatible with AGPL-3.0. All 170 current packages pass (MIT, Apache-2.0, ISC, BSD, BlueOak, MPL-2.0, CC-BY-4.0 data).
- Dependabot's first run proposed three major upgrades: `@types/node` 26, TypeScript 7 (failed CI) and PostgreSQL 19. All were declined, and Dependabot now skips major versions of these three (see `.github/dependabot.yml`).

---

## Phase 1 — Backend Core

**Goal:** a running API server with database access, configuration, logging, error handling and a job queue: the plumbing every later feature uses.

**Tasks**
- [x] Fastify server in `apps/api`, organized by feature modules (TR-1.4, TR-3.2)
- [x] Environment configuration validated with Zod at startup; refuse to start if settings are missing (TR-11.6)
- [x] Drizzle ORM connected to PostgreSQL, with migrations under version control (TR-4.2)
- [x] Database conventions: UUID v7 primary keys, `timestamptz` columns, `archived_at` helper (TR-4.3, TR-4.4, TR-4.7)
- [x] Separate database roles for migrations and for the running app, with least privilege (TR-4.11)
- [x] Request validation with Zod schemas (TR-3.3)
- [x] Standard JSON error format; no stack traces in responses (TR-3.5)
- [x] Structured JSON logging with Pino, with secrets redacted (TR-11.11)
- [x] OpenAPI description generated from route schemas (TR-3.4)
- [x] `/api/health` endpoint reporting app and database status (TR-3.9)
- [x] pg-boss job queue set up (TR-3.7)
- [x] Email sending through Nodemailer as a queued job, with retries; delivered to Mailpit in development (TR-6.1, TR-6.2, TR-6.4)
- [x] Email templates as plain TypeScript functions producing HTML and plain text (TR-6.3; see notes)
- [x] File storage interface with a local-disk implementation (TR-7.1, TR-7.2)
- [x] Organization settings table: name, default time zone, T-shirt sizes, invitation expiry, session timeout (NFR-3.5)
- [x] Integration tests run against a real PostgreSQL (Testcontainers) (TR-10.1)
- [x] VS Code launch configurations and tasks for running and debugging (added at the owner's request)

**Exit criteria**
- [x] `/api/health` returns OK with the database connected.
- [x] A test email queued from a script (`pnpm email:test`) arrives in Mailpit.
- [x] Migrations run cleanly on an empty database (`pnpm db:reset`), and can be run again safely.

**Notes**
- **Database roles.** The app connects as `raceorg_app`, which can read and write data but can't change the schema or read migration history. Migrations run as the owner (`raceorg`) through `pnpm db:migrate`, which also grants `raceorg_app` its privileges. In development the role is created by `docker/postgres/init-dev.sql`, which runs only when the database volume is first created (`pnpm db:reset` recreates it). Creating the role in production is a Phase 12 task.
- **Job queue tables.** pg-boss's tables live in the `pgboss` schema and are installed by `pnpm db:migrate`. The app role has full use of that schema so pg-boss can manage its own tables.
- **Email templates.** React Email has merged its components into a package that also bundles its CLI and preview server, which is too heavy to ship in production for a few emails. Templates are plain functions in `apps/api/src/email/templates/` using a shared inline-styled layout. TR-6.3 updated.
- **UUID v7** is generated by the app (the `uuid` package), not by the database. PostgreSQL 18 has a built-in `uuidv7()`, but generating in the app keeps PostgreSQL 17 supported.
- **Organization settings** has no logo or gear categories yet. The logo needs the file metadata table (Phase 5), and gear categories become their own table with icons in Phase 4.
- **File metadata table** (TR-7.2: owner, original name, type, size) is created in Phase 5 with the first uploads. Phase 1 provides the storage interface only.
- **Tests** start a PostgreSQL 18.7 container once per run, migrate it as production would, and connect as the restricted app role. Drizzle wraps database errors; use `dbErrorMessage()` in `apps/api/test/helpers.ts` to assert on PostgreSQL's message.
- **API docs** (Swagger UI) are at http://localhost:3000/api/docs outside production.
- **VS Code debugging** was verified by the owner: **Full stack: API + Web** starts the services, the API and Vite under the debugger, then opens Chrome. The web config runs Vite as a Node debug session and uses `serverReadyAction` to open Chrome when Vite prints its URL. A background task with a problem matcher proved unreliable (Vite prints its version and "ready" on one line).
- **Setup lessons:** VS Code must be started from a desktop session that began after the owner joined the `docker` group (log out and back in), and after PATH changes VS Code needs a full restart. A Vite server left running blocks a new one ("Found another Vite dev process").

---

## Phase 2 — Frontend Foundation and Design System

**Goal:** the React app shell and the full RaceOrg design system from [UIStyleGuide.md](../UIStyleGuide.md), so every later screen is built from finished components.

**Tasks**
- [x] Vite + React 19 app in `apps/web`, with React Router and TanStack Query (TR-2.1, TR-2.3, TR-2.4)
- [x] Tailwind CSS v4 with the `--ro-*` color tokens for dark and light modes (Style Guide §11)
- [x] Theme switching: follow the system setting, with a user override (Style Guide §2.5)
- [x] Fonts: Chakra Petch, Share Tech Mono, IBM Plex Sans, self-hosted via Fontsource
- [x] API client with the session cookie and CSRF token handling (TR-1.5, TR-5.13)
- [x] Form handling: React Hook Form and the Zod resolver installed; field components work with `register()`. First real form in Phase 3 (TR-2.5)
- [x] UI components (Style Guide §11.1), each with tests and an accessibility (axe) check:
  - [x] `Button`
  - [x] `Softkey`, `SoftkeyLink`, `SoftkeyBar`
  - [x] `RotarySwitch`
  - [x] `LedSwitch`
  - [x] `DisplayField`, `CallsignInput`, `Select`
  - [x] `Stepper`
  - [x] `StatusTag`
  - [x] `SMeter`, `SlotMeter`
  - [x] `Readout`, `ReadoutItem`
  - [x] `VfoKnob`: mouse wheel (with `passive: false`), drag, keyboard, step buttons (Style Guide §6.9)
  - [x] `GearIcon`, using the files in `Docs/ui-assets/icons/`
  - [x] `EmptyState`, `LoadingState`, `ErrorState`, `Led`
- [x] Page layouts: phone and tablet (bottom navigation), desktop (top bar + side navigation) (Style Guide §8)
- [x] A component gallery page, available in development only, showing every component in both themes
- [x] Error page, not-found page, loading and empty states
- [x] Playwright set up, with smoke tests on desktop and phone sizes (TR-10.3)
- [x] axe-core checks in component and end-to-end tests; builds fail on serious violations (TR-9.2)

**Exit criteria**
- [x] The component gallery shows every component correctly in dark and light modes, at 360 px and at desktop width. (Verified by screenshots and by a Playwright check for horizontal overflow at 360 px.)
- [x] All components pass axe checks and work by keyboard alone. (axe passes in unit tests and in a real browser, including color contrast in both themes; keyboard behavior is covered by tests.)

**Notes**
- Versions: React 19.3, React Router 8.5 (same API as 7), TanStack Query 5, Tailwind CSS 4.3, Playwright 1.65.
- **Component gallery:** http://localhost:5173/dev/gallery (link in the side navigation in development). It is loaded on demand and left out of production builds.
- **Bundle size:** the production JavaScript is 114 KB gzipped, well under the 250 KB budget (TR-2.12).
- **Fonts are self-hosted** with the Fontsource packages (OFL-1.1) instead of loading from Google Fonts: no third-party requests, and it fits the strict Content-Security-Policy planned for Phase 3.
- **Icons:** `GearIcon` loads the SVGs straight from `Docs/ui-assets/icons/` (one source of truth), converted to React components by vite-plugin-svgr. Vite resolves their React imports from the web app (`resolve.dedupe` in `vite.config.ts`).
- **Theme:** stored in the browser (`localStorage`) for now; Phase 4 also saves it to the user's profile. A small inline script in `index.html` applies the theme before the page paints. **Phase 3's Content-Security-Policy must allow this script by hash.**
- **Accessibility fix from the browser tests:** the VFO knob's step keys now keep their visible text ("−1H") in their accessible name, with the longer description ("one hour earlier") added for screen readers (WCAG 2.5.3, label in name).
- **Unit tests vs browser tests:** axe in unit tests (jsdom) can't measure color contrast, so contrast is checked by the Playwright tests in a real browser, in both themes.
- **Radix UI / React Aria** (TR-2.6) aren't installed yet: no component so far needs one (native elements cover them). Add one with the first dialog or menu, likely in Phase 3.
- The pages for Races, Calendar and Profile are placeholders pointing to the phase that builds them. "Mine" shows the system status (API and database health) until assignments arrive in Phase 7.

---

## Phase 3 — Authentication, Invitations and Roles

**Goal:** secure login, invitation-only accounts and the complete permission system.

**Tasks**
- [x] Database: users, sessions, invitations, role assignments (Administrator, Race Coordinator per race, Race Organizer per race)
- [x] Password hashing with Argon2id; password rules (12+ characters, breached-password check) (TR-5.4, TR-5.5)
- [x] Login and logout with server-side sessions in secure cookies (FR-2.1, FR-2.2, FR-2.8, TR-5.1, TR-5.3)
- [x] Inactivity timeout and maximum session lifetime (FR-2.7, TR-5.2)
- [x] CSRF protection and security headers (TR-5.13, TR-5.14)
- [x] Rate limiting and temporary lockout on login, password reset and invitation acceptance (NFR-2.5, TR-5.7)
- [x] Password reset by email, and change password (FR-2.5, FR-2.6)
- [x] CLI command to create the first Administrator: `pnpm admin:invite <email>` (NFR-3.6, TR-3.8)
- [x] Invitations (FR-3.1–3.8):
  - [x] Administrator invites by email with a role; Race Organizer invitations are linked to races
  - [x] Single-use, expiring, hashed tokens (TR-5.6, NFR-2.8)
  - [x] Invitation list: resend and revoke
  - [x] Acceptance page: set password, complete profile, contact-sharing choice (FR-3.7, FR-7.8)
  - [x] Race Coordinators can invite Race Organizers for their own races (FR-3.10)
  - [x] Bulk invitations (S) (FR-3.9)
  - [ ] Race Coordinators link existing Race Organizer accounts to their races (S) (FR-3.11): moved to Phase 5 with race management
- [x] Central authorization module covering all roles and race scopes (TR-5.9, NFR-2.3)
- [x] Every route declares its permission; the server refuses to start if one doesn't (TR-5.10)
- [x] Account management: deactivate and reactivate users; grant and revoke Administrator; protect the last Administrator (FR-1.3, FR-1.4, FR-2.4)
- [x] Permission-matrix tests (TR-5.12)
- [x] Screens: login, forgot/reset password, accept invitation, invitations, users, profile (account, change password, sign out)
- [x] Development role switcher (TR-12.4–12.7):
  - [x] `pnpm db:seed` creates test users for every role and race scope, plus a sample race to scope them to (extended with more sample data in later phases)
  - [x] Dev-only endpoint to log in as a seeded user, registered only when `NODE_ENV=development` and `DEV_ROLE_SWITCHER=true`; server refuses to start with the flag in production
  - [x] Role switcher in the web app (dev builds only), showing the active user and role
  - [x] Tests: endpoint absent in production configuration; switched sessions go through normal permission checks
  - [x] VS Code task for seeding
- [x] Full-stack browser tests: sign in/out, invite → email → accept, role switcher (with real API, database and Mailpit)

**Exit criteria**
- [x] An Administrator created by the CLI can invite an Operator, who accepts, logs in and logs out. (Covered by the full-stack Playwright test and the invitation API tests; `pnpm admin:invite` verified against the dev database.)
- [x] Permission-matrix tests pass for every role. (72 matrix cases plus route-level tests.)

**Notes**
- **Seeded test users** (`pnpm db:seed`, development only; password `radio-check-one-two`): admin@, coordinator@ (coordinates the "Ridgeline 100K" sample race), organizer@ (linked to it), operator1@–operator3@ (operator2 has contact sharing off), all `@raceorg.test`. The role switcher signs in only as `@raceorg.test` users.
- **Sessions:** the cookie holds a random token; the database stores only its SHA-256 hash. Inactivity timeout comes from the organization settings (default 30 minutes); absolute lifetime `SESSION_MAX_AGE_DAYS` (default 7). Changing a password or resetting it ends all sessions; deactivation does too.
- **CSRF:** each session has its own token, sent in a readable `raceorg_csrf` cookie and echoed by the web app in the `x-csrf-token` header on every state-changing request. Public endpoints (sign-in, reset, invitation acceptance) accept only JSON bodies, which browsers can't send cross-site without permission, plus `SameSite=Lax` cookies.
- **Lockout:** 5 wrong passwords pause sign-in for that account for 15 minutes; the message is the same for unknown emails, so it doesn't reveal which addresses have accounts. Rate limit: `AUTH_RATE_LIMIT_PER_MINUTE` per IP (default 10), in memory (fine for one server; revisit if we run several).
- **Breached passwords (TR-5.5):** checked with Have I Been Pwned's range API (only a 5-character SHA-1 prefix is sent). If unreachable, the check is skipped and logged. Also rejects passwords containing the user's name, email or callsign. Bundled password lists were rejected: the common one is 8.5 MB under a CC BY-SA license that may not suit AGPL.
- **Security headers:** API responses get a strict policy (`default-src 'none'`, no framing). The HTML page's policy (including the hash for the theme script in `index.html`) is set where the web app is served, which happens in Phase 12.
- **Races table:** a minimal `races` table (name, dates, time zone, status) exists so roles can be scoped to races; Phase 5 extends it.
- **Callsigns** are only trimmed, upper-cased and length-limited (1–12): no format check, per the owner's decision.
- **Browser tests** now run the real API: `pnpm test:e2e` needs the Docker services up and migrated, and re-seeds the test users first. People the tests invite use `@e2e.raceorg.test`, which the seed removes.
- **Bundle:** 158 KB gzipped for the main bundle (validation and form libraries added ~45 KB); admin pages load on demand.
- **Confirmations** for deactivate/revoke use the browser's built-in `confirm()` for now; replace with an accessible dialog component when Radix/React Aria is added.

---

## Phase 4 — Operator Profile and Gear

**Goal:** operators can manage their own profile, contact-sharing choice and gear inventory.

**Tasks**
- [x] Gear categories table, with an icon for each (seeded by a migration from Style Guide §5.2)
- [x] Profile fields: callsign (unique, uppercase), name, mobile and other phone, mailing address, T-shirt size (FR-7.1–7.3)
- [x] License class and emergency contact (S) (FR-7.4)
- [x] Operators edit their own profile; Administrators edit anyone's, including the sign-in email (FR-7.5, FR-7.6)
- [x] Contact-sharing switch in the profile (FR-7.9)
- [x] Contact visibility rules: one central rule (`can.seeContact`) covering FR-7.7, FR-7.10, FR-10.3, FR-12.2 and FR-1.11, with a test for each case; the only screens showing other people's contact details so far are Administrator-only (TR-5.11)
- [x] Gear inventory: add, edit, remove; category, description, quantity, notes (FR-8.1, FR-8.2, FR-8.4)
- [x] Gear capability details: bands, modes, power (S) (FR-8.3), shown only for radio categories; common bands as toggles plus an "other bands" field
- [x] License class: U.S. classes in a list, or "Other (non-U.S.)" with free text (FR-7.4)
- [x] New gear categories with icons: GMRS repeater (a radio) and First aid kit
- [x] Gear category icons (Style Guide §5)
- [x] Administrators view everyone's gear and filter operators by gear category, plus search (FR-8.5)
- [x] Administrators manage gear categories: add, rename, change icon, reorder, retire/restore (S) (FR-8.6)
- [x] Theme preference saved to the profile (Style Guide §2.5)
- [x] Screens: Profile (details) and Gear, switched with softkeys; Operators directory and operator detail; Gear categories
- [x] Seed data: sample gear and T-shirt sizes for the test operators

**Exit criteria**
- [x] An operator can complete their profile and gear list on a phone. (Full-stack browser test; screens checked at phone size.)
- [x] Contact details are hidden or shown exactly as the visibility rules require. (12-case contact-visibility matrix; directory and other people's profiles are Administrator-only, covered by API tests.)

**Notes**
- **Sign-in email:** operators can't change their own; an Administrator changes it on the operator's page. Self-service change needs an email-verification step so nobody locks themselves out or takes over another address; added to the backlog. This narrows FR-7.5 slightly; the owner confirmed admin-only is fine for now.
- **Race Organizers** have no operator profile (FR-1.8): their profile shows only name and phone, and the API ignores operator-only fields for them.
- **Mailing address** is one free-text field, so it works for any country (no US-style state/ZIP fields).
- **Contact visibility** for races (Coordinators, teammates, Organizers) is defined and tested now, and gets used by the screens in Phases 6–8 that show other people's details.
- **Gear categories** are a table, not an organization setting. Retired categories stay on existing items (shown as "retired" when editing) but can't be chosen for new ones.
- **Theme:** signed in, the profile's saved theme wins over the browser's; signed out, the browser remembers the choice.
- **Accessibility fix:** buttons with extra screen-reader text (e.g. "Edit" + the item name) had the space inside the hidden text, so the name became "EditDual-band mobile". Fixed everywhere; convention recorded in CLAUDE.md.
- **Test reset** restores the default gear categories from the migration files after truncating tables.
- **Gear description** is optional (owner decision); an item without one is shown and named by its category, e.g. "Edit First aid kit".
- **License class** is still stored as text: a U.S. class is stored by name; anything else is what the operator typed. A stored value that isn't a U.S. class opens as "Other".
- **Radio categories:** each category has a "Radio" flag (Administrators toggle it on the Gear categories page). Only radio items show bands, modes and power, and the API clears those fields when an item is in a non-radio category. Handheld, VHF/UHF mobile, HF radio and GMRS repeater are radios by default.
- **Bands:** common bands (HF 160–10 m, 6 m to 23 cm, GMRS, MURS) are toggle chips stored as codes (`band_codes`); anything else goes in "Other bands or frequencies", which keeps the original `bands` column.

---

## Phase 5 — Races, Stations and Race Roles

**Goal:** race managers can set up a race completely: details, stations, required gear, documentation, coordinators and organizers.

**Tasks**
- [x] Race details: name, dates (including multi-day races), venue, time zone, status, tracking system (FR-4.3, FR-4.4, FR-4.6)
- [x] Create, edit, cancel and delete races; delete warns and suggests archiving (FR-4.1, FR-4.2, FR-4.11)
- [x] Race organizer contacts, optionally linked to Race Organizer accounts (FR-4.5)
- [x] Documentation page and guidelines: rich-text editor (TipTap), sanitized on the server (FR-4.7, FR-4.8, TR-2.9, TR-5.15)
- [x] File metadata table: owner, original name, type, size, storage key (TR-7.2)
- [x] File attachments: type and size checks, downloads only through the API (FR-4.7, NFR-2.7, TR-7.3, TR-7.4)
- [x] Stations: number, name, location, coordinates, open and close times, slots, notes (FR-5.1–5.7)
- [x] Database rules: unique station number per race; closing time after opening time (TR-4.5)
- [x] Station required gear (FR-6.1–6.3)
- [x] Assign and remove Race Coordinators for a race, with the contact-visibility notice (FR-1.5–1.7, FR-1.12)
- [x] Link and unlink Race Organizer accounts, by Administrators and the race's Coordinators; organizer read-only views (FR-1.8–1.11, FR-3.11)
- [x] Copy a race to start next year's event (S) (FR-4.10)
- [x] Station map links (C, pulled forward: a simple link) (FR-5.8)
- [x] Net Control station, one per race; new stations numbered from 00 (FR-5.9, FR-5.10; added by the owner)
- [x] Screens: race list, race details, race editor, station editor, documentation, guidelines

**Exit criteria**
- [x] An Administrator can set up a full race; a Coordinator can edit only their own races; an Organizer can only view their linked races (covered by tests). (API tests per role; full-stack browser tests for all three.)

**Notes**
- **Race page** has four softkey sections: Overview (details, organizer contacts, Coordinators, Organizer logins, Administration), Stations, Docs (documentation and files) and Guidelines. On phones the softkeys wrap to two columns (`SoftkeyBar wrap`).
- **Times:** station times are entered and shown as wall-clock times in the race's time zone; the API converts them to UTC (`zonedToUtc` / `utcToZoned` in `packages/shared/src/time.ts`, built on `Intl`, tested across daylight-saving changes). A time skipped by the clocks going forward moves to just after the change.
- **Cancelling** a race (setting or clearing the Cancelled status) is Administrator-only (FR-4.1); Coordinators can change the other statuses.
- **Deleting** a race checks a history count (assignments and reports) and refuses without confirmation when there is any (FR-4.11). There is no history to count until Phases 7 and 9, so for now the UI always asks for confirmation; Phase 10 adds archiving as the alternative.
- **Copying** moves stations to the new dates keeping the same race-local times, and copies required gear, contacts (without their account links), documentation, guidelines and files (each file gets its own stored copy). Coordinators and Organizer links are not copied.
- **Rich text** is sanitized with `sanitize-html` to headings (h2–h4), paragraphs, emphasis, lists, quotes, code, rules and http/https/mailto/tel links (given `rel="noopener noreferrer nofollow"`). The TipTap editor loads only when someone edits (separate 129 KB gzip chunk; initial bundle 174 KB gzip).
- **Files:** type detected from content with `file-type` (PDF, PNG, JPEG, GIF, WebP, Office Open XML and OpenDocument); plain text (.txt, .csv, .md) accepted when the content is valid UTF-8 text. Size limit `UPLOAD_MAX_MB` (default 20). Downloads are attachments with `nosniff` and `no-store`. Legacy .doc/.xls files are refused.
- **Organizer contacts** are visible to everyone who can see the race. Linked Race Organizer logins are listed only to race managers.
- **Coordinator appointment** sends an email that says their contact details will be visible to the race's Race Organizers (FR-1.12); the same notice is shown next to the "Add a Race Coordinator" list.
- **Net Control** is a flag on a station, at most one per race (partial unique index). Saving a station as Net Control clears it from the previous one in the same transaction; the form says which station it replaces. Copying a race keeps it. A new station's number is the lowest free one from 00 (`nextStationNumber` in shared), shown two digits wide.
- **License check fix:** `pnpm licenses list` covered only the root package, so the check had been seeing 200 of the project's 586 packages. It now runs with `--recursive`; all pass.
- **Seed data:** Ridgeline 100K now has details, six stations (with required gear and one with coordinates), an organizer contact, documentation and guidelines; a second race, Canyon Rim 50, has no Coordinator or Organizer. The seed also removes races the browser tests create (`E2E …`) and their files.

---

## Phase 6 — Calendar and Requests to Work

**Goal:** operators see the race calendar and ask to work races and stations.

**Tasks**
- [x] Race calendar: month view and list view; Race Organizers see only their races (FR-9.1, FR-9.2, TR-2.8)
- [x] ~~`RotarySwitch`~~ Softkeys used to choose the calendar view (owner preferred softkeys, matching the other screens; Style Guide §6.2)
- [x] Calendar shows the operator's own request and assignment status (S) (FR-9.3)
- [x] Request to work a race: availability, stations in order of preference, gear to bring (FR-10.1, FR-10.2, FR-10.4)
- [x] Partial availability time window (S) (FR-10.5)
- [x] Change or withdraw a request until the race starts; requests only when a race is open (FR-10.6, FR-10.7)
- [x] My Requests list with status (FR-10.8)
- [x] Screens: calendar, race request form, My Requests
- [x] Race frequencies: simplex and repeater, offset, tone, mode, priority and notes, any number per race (FR-4.12; owner request during Phase 6)

**Exit criteria**
- An operator can find a race on the calendar and submit, change and withdraw a request on a phone.

**Notes**
- **Calendar** (`/calendar`) is our own accessible month grid (a table with a caption, weekday headers, `aria-current="date"` on today, week start from the browser's locale) plus a list view, instead of FullCalendar (TR-2.8 allows an equivalent). Softkeys (F1 Month, F2 List, F3 Mine) choose the view, as on the race and profile screens (the owner found the rotary knob out of place); the view and month are kept in the address (`?view=month&month=2027-06`). Phones open on the list. Multi-day races appear on each of their days. Your races are filled amber in the grid (with the request status in screen-reader text) and show a status tag in the list; open races you haven't requested show a "Request to work" link. *Mine* lists races you have an active request for, coordinate or organize.
- **Requests** (`/races/:id/request`, softkey F5 "Request", operators only): availability (Available / Maybe / Not available), stations in order of preference (add from a list, move up/down, remove), each shown with its open hours in race time so operators can check they're free, an "Any station" switch (alone, or after the listed stations; a request needs one or the other), gear chips from the operator's inventory, an optional "only part of the race" time window in race time (defaults to the first station opening and last closing), and notes. One request per operator per race (unique index); "Not available" keeps no stations, gear or window.
- **When requests can change:** a new request (including re-sending a withdrawn one) needs the race to be Open for Requests and not started (FR-10.7). An existing request can be changed or withdrawn until the race starts, even after requests close (FR-10.6), unless the race is cancelled or completed. The race "starts" at its first station opening, or at midnight (race time) on its first day if it has no stations. Withdrawing after requests close asks for confirmation, since it can't be undone.
- **Statuses:** Pending, Assigned, Not Assigned, Withdrawn (FR-10.8). Phase 7 sets Assigned and Not Assigned; changing an assigned request keeps its status, so Phase 7 must decide whether a change should alert the Coordinator.
- **Mine page** heading is now "Mine", with *My assignments* (filled in Phase 7) and *My requests* (operators only; each links to the race's request page).
- **Race Organizers** can't make requests (403), and aren't offered the Request softkey or calendar links.
- **Any station** is stored as `race_requests.any_station` (migration 0010, which marks earlier requests with no stations as Any station).
- **Seed:** operator2 (Quinn) has a pending request for Ridgeline 100K (Ridge Top, then Lookout, then any station). operator3 (Riley) is used by the browser journey, which runs at phone size: find the race on the calendar, request two stations and gear, change availability, withdraw, and see it on Mine.
- **Frequencies** (owner request during Phase 6, FR-4.12): a race section (softkey F3 "Frequencies"; Docs, Guidelines and Request moved to F4–F6). Each entry has a priority (Primary, Secondary, Backup, Other), an optional name or use, simplex or repeater, the frequency in MHz (a repeater's output), a repeater's offset (any split, e.g. +0.600 or −5; the form shows the transmit frequency), mode (FM, narrow FM, AM, USB, LSB, DMR, D-STAR, Fusion, P25, other), tone (none, PL on transmit, tone squelch, or DCS with a code), a repeater callsign and notes for operators. Stored in Hz (`bigint`) so there are no rounding errors; listed primary first, then by frequency. Race managers (Administrators and the race's Coordinators) edit; everyone who can see the race reads them. Copying a race copies its frequencies. The sample race's frequencies moved from its documentation into the list. Phase 8's printable schedules should include them.
- **Browser tests and the sign-in rate limit:** the full-stack suite signs in about 10 times per run, the API's limit per minute. Resolved in Phase 7: the tests run their own API with a higher limit.

---

## Phase 7 — Staffing, Assignment and Coverage Screen

**Goal:** race managers staff races using the coverage screen, and operators see their assignments.

**Tasks**
- [x] Request review: requested stations, availability and offered gear for each request (FR-11.1)
- [x] Assign, move and remove operators, including people who didn't request; transaction locking prevents overfilling (FR-11.2, TR-4.6)
- [x] Slots filled against needed, with understaffed stations highlighted (FR-11.3)
- [x] Warnings for overlapping assignments and times outside stated availability (S) (FR-11.4, TR-4.9)
- [x] Required gear coverage per station, and gear matching in request review (S) (FR-6.4, FR-6.5)
- [x] Coverage screen (Style Guide §7.1):
  - [x] `CoverageScope`: operators on duty against needed, per hour
  - [x] `StationWaterfall`: station open windows, brightness by staffing
  - [x] `VfoKnob` time cursor linking scope, waterfall and the open-stations readout
  - [x] Table alternative and narrow-screen layout
- [x] My Assignment phone screen: station, times, team, required gear checklist, links to documentation (FR-11.5, Style Guide §8)
- [x] Team view: names and callsigns of the race team, plus contact details for those who opted in (FR-10.3)
- [x] Email notifications for assignment changes and race updates (S) (FR-11.6)
- [x] Message all assigned or all requesting operators by email (S) (FR-11.7)

**Exit criteria**
- A Coordinator can fully staff a sample race from the coverage screen, using the mouse wheel on the VFO knob.
- An assigned operator sees their assignment and team on a phone.

**Notes**
- **Assignments** (`assignments` table, migration 0012): one row per operator per station, covering the station's whole window. Assigning, moving and removing lock the station row (`SELECT … FOR UPDATE`) so two managers can't overfill it (TR-4.6, tested with simultaneous requests). Stations can't drop their slots below the number assigned. Removing a station removes its assignments and emails those operators. Deleting a race with assignments now asks for confirmation (FR-4.11).
- **Coverage screen** (`/races/:id/coverage`, managers and the race's Organizers): header (dates, tracking system, countdown, slots filled), tuner row (cursor time, on duty / needed, open-station chips, 132 px VFO knob in 15-minute steps), scope (needed outline vs on-duty bar per hour, cursor hour in the ok color), waterfall (bars by staffing using the new `--ro-wf-*` tokens; bars are buttons), "Show as table", and on phones step buttons and stacked station cards. Selecting a station opens its staffing panel: assigned operators (move, remove), gear coverage with shortfalls (FR-6.4), and candidates: this station's requesters by preference, then "any station", other requesters, and (on search or "Show everyone") every active operator, with warnings and matching gear (FR-6.5, FR-11.4).
- **Requests** (`/races/:id/requests`, managers): every request grouped by status with availability window, station choices, gear and notes; one-click "Assign to <station>" for requested stations with room; "Not needed" / "Back to pending"; and "Email operators" to everyone assigned or everyone who requested (FR-11.7; replies go to the sender).
- **Team** (`/races/:id/team`): assigned operators by station, with phone and email only as `can.seeContact` allows (FR-10.3). The session actor now carries the races a user is assigned to.
- **My Assignment** (Mine page, and `/mine/assignments/:id`): the next assignment in full, per Style Guide §8: LCD panel (race, station, times, date, countdown, team meter, location, notes), 2×2 keys (Directions = map link when the station has coordinates; Station docs; My team; Submit AAR disabled until Phase 9), and the bring list as checkboxes saved in the browser. Later and past assignments are listed below.
- **Emails** (FR-11.6): assigned, moved (both stations), removed, station or race changes for assigned operators, and a note to Coordinators when an assigned operator withdraws.
- **Seed:** ten more sample volunteers (`operator4`–`operator13`, `N5OPD`-style callsigns), eleven requests with a mix of choices, windows, Maybe and Not available, and three assignments, so the sample race starts 3 of 12 filled and can be fully staffed. The browser journey does exactly that, turning the knob with the mouse wheel.
- **Browser tests** now start their own API on port 3100 with a high sign-in limit (Phase 6's rate-limit note is resolved).
- **Not done here:** notifying a Coordinator when an assigned operator changes (rather than withdraws) their request. (Shifts within a station were added in Phase 8.)

---

## Phase 8 — Schedules, Printing and Export

**Goal:** printable and exportable race schedules.

**Tasks**
- [x] Schedule view: stations, times, assigned operators, organizer and coordinator contacts, tracking system (FR-12.1, FR-12.3)
- [x] Phone numbers and emails shown according to viewer role and contact sharing (FR-12.2)
- [x] Access for race managers, assigned operators and the race's Organizers (FR-12.5)
- [x] Print stylesheet for Letter and A4 (FR-12.4, TR-8.1)
- [x] PDF export in the browser with `@react-pdf/renderer` (S) (FR-12.6, TR-8.2)
- [x] CSV export with formula-injection protection (S) (FR-12.6, TR-8.3)
- [x] Gear summary print (C) (FR-12.7): on the schedule, for race managers
- [x] Shifts: assign operators for part of a station's hours and staff the remaining time (owner request; FR-11.2–11.4 updated)

**Exit criteria**
- Printed schedules fit Letter and A4 and match the visibility rules for each role (covered by tests).

**Notes**
- **Shifts** (owner request at the start of Phase 8; migration 0013 gives existing assignments their station's hours): each assignment has its own hours inside the station's window. Assigning without hours uses the station's window cut to the operator's stated availability. The station panel lists the times **still needed** (and how many); choosing one sets the hours to fill, and each candidate is offered those hours cut to their availability ("Hours: 10:00–12:00 (their availability)"). Assigned operators show their hours, with **Hours** to change them. Capacity allows shifts to share a slot so long as no more than `slots` are on duty at once (TR-4.6 still locks the station). Overlap and availability warnings use the shift's hours. The waterfall fills each bar stretch by stretch; the header shows stations fully staffed and the share of hours covered; the scope counts the fewest on duty in each hour, so a gap anywhere in the hour shows. Station hour changes move or cut shifts and remove (and email) any left outside. My Assignment, the team page and emails show the operator's own hours.
- **Schedule** (`/races/:id/schedule`, softkey "Schedule"; race managers, assigned operators and the race's Organizers): race details and tracking system, contacts and Coordinators, frequencies, each station with its operators' hours, phone and email (as `can.seeContact` allows) and the times not staffed, and for managers a gear summary. One API endpoint feeds the page, print and PDF; its response schema is the safety net for contact visibility.
- **Print:** navigation and buttons are hidden (`print:hidden`), colors switch to black on white in any theme, station blocks don't break across pages, and the layout has no fixed paper size (12 mm margins), so it fits Letter and A4. A browser test checks both widths for overflow, prints PDFs at both sizes, and checks the colors in both themes.
- **PDF:** `@react-pdf/renderer` (MIT) in the browser, Letter or A4 (default from the browser locale), built-in Helvetica. It loads only when someone downloads a PDF: a 467 KB gzip chunk; the initial bundle is 197 KB gzip.
- **CSV:** made on the server, UTF-8 with a byte-order mark, every value quoted, and values starting with `=`, `+`, `-`, `@`, tab or carriage return prefixed with an apostrophe (TR-8.3). One row per shift, times in race time.
- **Fixed along the way:** the candidate list kept showing the previous hours' suggestions while reloading, and Assign could use them; Assign now waits for the fresh list. Waterfall labels get their own background so they stay readable over mixed fills (contrast now checked in dark and light mode on the coverage screen). The Phase 3 documentation-editor browser test now waits for the editor to take focus before typing (it lost the first key under load).

---

## Phase 9 — After-Action Reports and Participation History

**Goal:** operators file after-action reports, and everyone can see their race history.

**Tasks**
- [x] Submit an after-action report for a race and station, on or after race day, with attachments (FR-13.1–13.3)
- [x] Edit window after submission (S) (FR-13.4)
- [x] All operators can read reports; browse and filter by race, station, author and date; no access for Race Organizers (FR-13.5, FR-13.6, FR-13.9)
- [x] Race-level report by race managers (S) (FR-13.7)
- [x] Full-text search of reports (TR-4.8)
- [x] Participation history built from completed assignments (FR-14.1)
- [x] Mark assignments as worked or no-show; Administrators add historical entries (FR-14.4)
- [x] My History screen, and history on the operator directory for Administrators (FR-14.2, FR-14.3)

**Exit criteria**
- After a sample race is marked complete, operators can file reports and see the race in their history.

**Notes**
- **Reports** (`reports` table, migration 0014): one per author per station, or per race for race-level reports (unique with `NULLS NOT DISTINCT`). Three plain-text sections (what went well, issues, recommendations); at least one must be filled in. The station's number and name are kept with the report (`stationLabel`), so it still reads correctly if the station changes or is removed.
- **Who and when:** an operator assigned to a station (any shift, not marked no-show) reports on that station; a race's Coordinators and Administrators can also write one race-level report (FR-13.7). Reports open on race day in the race's time zone (FR-13.3) and never for cancelled races. The author can edit, attach and remove files for `reportEditDays` (organization setting, default 14) after submitting (FR-13.4). There's no screen to change that setting yet; it belongs on the organization settings screen in Phase 10.
- **Reading:** every operator, including Coordinators and Administrators, reads every report; Race Organizers get 403 and see no Reports links (FR-13.5, FR-13.9). Reports in archived races, and archived reports, are hidden (Phase 10 adds archiving).
- **Browse and search** (`/reports`, side navigation "Reports", Mine page link, and a race's "Reports" key): filter by race, station (once a race is chosen), author and race-date range, plus full-text search (PostgreSQL `tsvector` generated column with a GIN index, `websearch_to_tsquery`, English stemming, ranked by relevance). Filters live in the address, so a filtered list can be bookmarked or shared. 20 per page.
- **Attachments** reuse the race documentation upload checks, now in `apps/api/src/lib/uploads.ts` (`readUpload`, `sendFile`): type from content, size limit, downloads only through the API. Up to 20 files per report. Report files are kept apart from the race's documentation files (`files.reportId`), and copying a race doesn't copy them.
- **My Assignment's "Submit AAR" key** opens the race's Reports section from race day.
- **History** (`/mine/history`, linked from Mine): stations from races marked **Completed** (archived races included), without no-shows, plus past races an Administrator added (`history_entries`). Administrators see and edit anyone's history on the operator page (FR-14.3, FR-14.4).
- **Attendance** (FR-14.4): on the race's Team page, race managers mark each shift Worked or No-show once it has started (press again to clear), or "Mark everyone worked" for all unmarked shifts that have started.
- **Seed:** "Desert Sky 50K", dated eight weeks before each seed run, status Staffed, three stations, three assignments (Coordinator, operator1, operator2) and one report (operator2, Mesa Top). The browser journey marks it Completed, marks everyone worked, then operator1 files a report with an attachment, finds it by search and sees the race in their history.
- **Also fixed:** phone and email links on the team, staffing and race pages were too small as touch targets (WCAG 2.2 target size); they now have a 24 px minimum height.
- **Not done:** FR-13.8 (a Could: reports from earlier years of the same station) needs races linked year to year; left in the backlog.

---

## Phase 10 — Archiving, Audit Log and Data Administration

**Goal:** Administrators can archive old data, see who changed what, and export data.

**Tasks**
- [x] Archive and unarchive races (with their stations, requests, assignments and reports), user accounts and reports (FR-15.1, FR-15.3, FR-15.5)
- [x] Archived races are read-only; archived records are hidden from everyday views (FR-15.4, FR-15.6)
- [x] Archive view with search and filters (FR-15.4, TR-4.8)
- [x] Confirmation prompts; archive actions recorded in the audit log (FR-15.8)
- [x] Archive several records at once (S) (FR-15.7)
- [x] Audit log: append-only table, recorded for all key actions, with an Administrator view (FR-16.3, TR-4.10)
- [x] CSV export of operators, races and assignments, including archived data (S) (FR-16.1)
- [x] Organization settings screen (NFR-3.5)

**Exit criteria**
- Archiving and unarchiving a race restores everything exactly; every key action appears in the audit log.

**Notes**
- **Archiving a race** sets `races.archivedAt` only. Its stations, requests, assignments and reports are hidden and read-only *through* the race, so unarchiving restores them exactly, with nothing to copy back (an API test compares every row before and after). Individually archived reports keep their own flag, so they stay archived when their race is unarchived.
- **Read-only:** `loadRace(db, actor, id, { write: true })` refuses changes to an archived race with 409 `RACE_ARCHIVED`; `loadManagedRace` always passes `write`. Requests, attendance, reports and Coordinator and Organizer changes use it too. Administrators can still open an archived race (with an "Archived" banner and an Unarchive button); everyone else gets 404. The race detail has `archived`, and `permissions.manage` is false while archived.
- **Hidden from everyday views:** race lists and the calendar, My requests, My assignments, the report lists, the operator directory and assignment candidates. Participation history still includes archived races (FR-14.2).
- **Archiving accounts** (Users page, "Archive") ends their sessions and blocks sign-in; history and reports stay. The last active Administrator, and your own account, can't be archived.
- **Archive view** (`/admin/archive`): archive races in bulk ("Completed races that ended before" a date, select, confirm); and browse archived Races, People and Reports with full-text search (prefix matching on names; the report search column for reports) and date filters, each with Unarchive.
- **Audit log** (`audit_log`, migration 0015): actor (with a name snapshot), action (create, update, delete, archive, unarchive), entity type and ID, a label, and the changed fields as `{ field: [before, after] }`. The app's database role has its UPDATE, DELETE and TRUNCATE rights revoked (`grantAppPrivileges`), which a test checks. Recorded for races (including copies and Coordinator and Organizer changes), stations, assignments (including attendance), invitations (create, resend, revoke, accept), accounts (role, active, profile edits by Administrators, archive), reports (create, archive), settings and history entries. Administrator view at `/admin/audit` with filters.
- **CSV exports** (Settings page): operators, races and assignments, archived records included, with the same formula-injection protection as the schedule CSV.
- **Settings screen** (`/admin/settings`): organization name, default time zone, T-shirt sizes, invitation expiry, sign-out after inactivity, and the report edit window; plus a logo (PNG, JPEG or WebP up to 1 MB; no SVG, which could carry script), shown in the page header and on the sign-in page. Email (SMTP) settings stay in the server environment.
- **Browser tests:** Vite now scans every source file for dependencies at startup (`optimizeDeps.entries`). It used to find new ones the first time a lazily loaded page opened, re-bundle and reload every open page, which caused the occasional first-run failures noted in earlier phases.

---

## Phase 11 — Hardening, and Administrator Role Preview

**Goal:** confirm the application is secure, accessible and fast before go-live, and let Administrators see the app as each role sees it.

**Tasks**
- [x] Role preview: Administrators view the app as an Operator, Race Coordinator or Race Organizer (or an Administrator, with sample data), with live or sample data, in production builds; read-only; no other role can use it (FR-1.13)
- [x] Security review against the OWASP Top 10 (NFR-2.4); fix findings
- [x] Dependency audit is clean (TR-5.17)
- [x] Multi-factor authentication with TOTP, optionally required for Administrators (S) (FR-2.9, TR-5.8)
- [x] Accessibility audit against WCAG 2.2 AA in both themes (NFR-1.3, TR-9.5); manual screen-reader checks of key journeys by the owner
- [x] Performance: initial JavaScript under 250 KB gzipped; pages under 3 s on 4G (NFR-3.1, TR-2.12)
- [x] End-to-end tests cover every key journey (TR-10.3)

Removed by the owner (2026-12-13): testing on phones and browsers is done by the owner by hand (NFR-1.1, NFR-1.2, TR-12.3); no load test (NFR-3.2); no additional seed data (TR-10.6 is met by the development seed).

**Exit criteria**
- No open high-severity security or accessibility findings; all tests pass.

**Notes**
- **Role preview** (`/admin/preview`, FR-1.13, TR-5.19). The preview is stored on the session (`sessions.preview_role`, `preview_data`, `preview_race_id`; migration 0016), and the auth hooks build the previewed Actor on every request (`auth/preview.ts`):
  - **Live data:** the Administrator's own account with only that role's rights: Operator; Race Coordinator of one race; or Race Organizer of one race (organizer kind, no callsign or assignments). It never has more rights than the Administrator.
  - **Sample data:** a made-up person (`SAMPLE_PERSONAS`) in the `sample` database schema; the Administrator role can be previewed this way only.
  - **Read-only:** every state-changing request is refused with 403 `PREVIEW_READ_ONLY` before the body is read. Only routes marked `allowInPreview` work: switching or ending the preview, and signing out.
  - **When it ends:** the preview stops by itself if the Administrator loses the role, or if the race is archived or deleted.
  - **On screen:** a banner on every page shows the role and data, with Change and End buttons. The theme switch doesn't save to the profile during a preview.
  - **No production-only code path:** the same routes run in every build, and a test runs a preview with a production configuration.
- **Sample data:** `pnpm db:migrate` rebuilds the `sample` schema after every migration, as a copy of each `public` table (`CREATE TABLE … (LIKE … INCLUDING ALL)`, no foreign keys). It fills it from `insertSampleData()` (`db/sample-data.ts`, shared with the development seed), with races dated from today and the organization's own settings and gear categories. The app refreshes it when a sample preview starts and the data is more than 7 days old.
  - Route modules receive `switchableDb(db)`: during a sample preview, a `preHandler` runs the rest of the request inside `runWithDatabase(sampleDb, …)` (AsyncLocalStorage). No module knows about the sample data.
  - The preview routes themselves always use the live database.
- **Two-step sign-in** (FR-2.9, TR-5.8; migration 0017):
  - **Codes:** TOTP (RFC 6238, `otpauth`), with a QR code drawn as an SVG path (`qrcode`, no images or scripts). A code from the same 30-second step can't be used twice (`totp_last_step`).
  - **Recovery codes:** 10 one-time codes, stored as hashes; replacing them needs your password.
  - **Signing in:** the password step returns a 5-minute `mfaChallenge`, with up to 5 tries; `POST /auth/login/mfa` completes the sign-in.
  - **Encryption:** secrets are encrypted with AES-256-GCM when `MFA_SECRET_KEY` is set.
  - **On the Profile page:** set up, turn off (needs your password), new recovery codes.
  - **Administrators:** they can reset someone else's two-step sign-in on the Users page.
  - **Required for Administrators:** Settings has a switch for this. Until an Administrator sets it up, they have Operator rights only and see a banner (no lock-out). You can't turn the switch on before setting up two-step sign-in yourself.
- **Security review (OWASP Top 10):**
  - Access control (TR-5.10 route declarations and the permission matrix) and injection (Drizzle parameters, sanitized rich text, CSV formula escaping) were checked.
  - So were cryptography (Argon2id, hashed tokens, encrypted TOTP secrets), misconfiguration (Helmet, strict API CSP, no API docs in production, generic 500s), sign-in protection (rate limits, lockout, breach check, two-step sign-in), logging and SSRF (only the fixed HIBP address is called).
  - Fixed: quotes and backslashes in download filenames now can't break the `Content-Disposition` header. Tokens in query strings (invitation links) and the CSRF header are now redacted from logs, which a test checks.
- **Dependencies:** `pnpm audit` is clean. Production dependencies had no advisories; five moderate ones in development tools (drizzle-kit's old esbuild loader, Testcontainers' glob and minimatch) are fixed with `overrides` in `pnpm-workspace.yaml`. CI now runs `pnpm audit`.
- **Accessibility:**
  - `e2e/accessibility.spec.ts` signs in as an Administrator and runs axe (WCAG 2.2 AA, with contrast) on 26 pages with real data, in dark and light mode.
  - A one-off best-practice pass found three minor issues, all fixed: station and frequency cards skipped a heading level, and the gear summary table had an empty column header.
  - Manual screen-reader checks of the key journeys are for the owner, along with phone testing.
- **Performance:**
  - The initial JavaScript is 203 KB gzipped (budget 250 KB); the rich-text editor, PDF and admin pages load on demand.
  - The production build's sign-in page loads in about 0.6 s on a throttled 4G connection (9 Mbit/s, 170 ms round trip), well under the 3 s goal.
- **End-to-end tests:** new journeys for role preview (both themes), two-step sign-in with a recovery code, and password reset by email. `waitForEmail` can now filter by subject and arrival time.
- **Sign-in race condition, fixed:** the session check the sign-in page starts could answer "signed out" after a quick sign-in had already succeeded, and send the user back to the sign-in page. This was the occasional "stuck on sign-in" failure in the browser tests, and could happen on a slow connection. `useSetSignedInUser` now cancels that check, which a unit test proves.

---

## Phase 12 — Deployment and Go-Live

**Goal:** RaceOrg running in production with backups and monitoring.

**Tasks — in the repository**
- [x] Production database roles: owner for migrations, restricted app role, created by the migrations from `DATABASE_APP_PASSWORD` (TR-4.11)
- [x] Production Docker image: API plus built frontend, with `pg_dump`/`pg_restore` (TR-11.1)
- [x] Production Docker Compose file, as the self-hosting option: app, PostgreSQL, Caddy (TR-11.2, TR-11.4)
- [x] Self-hosting behind an existing reverse proxy: Caddy behind a Compose profile, app port on `127.0.0.1`, nginx example (Deployment.md §4.2)
- [x] Render Blueprint (`render.yaml`) for the planned hosting (TR-11.3)
- [x] The API serves the web app with its own strict Content-Security-Policy; trusted-proxy setting (TR-5.14, TR-1.6)
- [x] Uploaded files on S3-compatible storage (Cloudflare R2) (TR-7.1)
- [x] Automatic, lock-protected migrations on start (TR-11.5)
- [x] Daily backups of the database and uploads to off-site storage, 30 daily and 12 monthly, failure emails to Administrators; restore command; restore procedure written and tested locally (NFR-3.3, TR-11.7–11.10)
- [x] Error tracking, server and browser, to Sentry or GlitchTip (TR-11.13); uptime monitoring documented (TR-11.12)
- [x] Go-live checklist and deployment guide ([Deployment.md](../Deployment.md)); short [Administrator Guide](../AdministratorGuide.md)
- [x] Browser tests against the production build (`pnpm test:e2e:prod`); CI builds the image

**Tasks — the owner's set-up** (step by step in [Deployment.md](../Deployment.md))
- [x] Test deployment on the owner's own server behind nginx (§4.2), before Render
- [ ] Branch protection on `main` (GitHub Free offers it for public repositories only; see Notes)
- [ ] Cloudflare: domain, DNS, two private R2 buckets with scoped tokens (§3.1–3.2)
- [ ] Transactional email provider, with SPF, DKIM and DMARC records (TR-6.5; §5)
- [ ] Render: Blueprint, custom domain and HTTPS (§3.4–3.5)
- [ ] Confirm `MFA_SECRET_KEY` is set (the Blueprint generates it) before anyone turns on two-step sign-in
- [ ] Uptime monitor alerting an Administrator; optional error-tracking DSN (§8)
- [ ] Restore tested against production backups, and recorded (§6.3)
- [ ] Create the first Administrator in production (`raceorg invite-admin`); configure organization settings
- [ ] Work through the go-live checklist (§9)

**Exit criteria**
- The production site is live over HTTPS, a restore from backup has been tested, and monitoring alerts reach an Administrator.

**Notes**
- **One image** (`Dockerfile`):
  - The API is bundled with esbuild (`apps/api/build.ts`). npm packages stay external and are installed in the image; `@raceorg/shared` is bundled in.
  - Every bundle entry sits directly in `apps/api/dist/`, the same depth as `src/`, so paths found from `import.meta.dirname` work in both. The migrations folder is now found from the repository root.
  - The image's entry point, `raceorg` (`docker/raceorg.sh`), migrates and starts the server. It also runs the maintenance scripts: `invite-admin`, `send-test-email`, `backup-now`, `backup-restore` and `migrate`.
- **Serving the web app** (`plugins/web-app.ts`, when `WEB_DIST_PATH` is set):
  - **Routing:** files from `apps/web/dist`. Hashed `/assets` files are cached for a year and everything else is `no-cache`. Unknown paths get `index.html`, except under `/api` and for missing files, which stay real 404s.
  - **The page's CSP:**
    - `default-src 'self'`.
    - Scripts: `'self'`, plus the hash of the inline theme script, computed from the built page at start-up.
    - `'wasm-unsafe-eval'`, for the PDF library's WebAssembly layout engine. It does not allow JavaScript `eval`.
    - `connect-src 'self' data:`, because that library loads its WebAssembly from a `data:` URL.
    - `style-src 'self'`, with no inline styles. That meant two changes: TipTap's injected `<style>` is turned off (`injectCSS: false`, its rules moved to `app.css`), and Vite no longer inlines fonts as `data:` URLs.
  - **Tested:** `e2e/production.spec.ts` (`pnpm test:e2e:prod`) runs the built server and visits the main pages, the rich-text editor and the PDF download, failing on any CSP violation or page error.
- **Database roles:**
  - `pnpm db:migrate` creates the app role if it is missing, or keeps its password in step, using `DATABASE_APP_PASSWORD` (or the password in `DATABASE_URL`). PostgreSQL quotes the name and password itself (`format('%I', '%L')`).
  - `DATABASE_URL` can be left out: it is built from `MIGRATION_DATABASE_URL`, the role and its password. That lets the Render Blueprint generate the password.
  - Migrations hold a PostgreSQL advisory lock, so instances starting together take turns. A test runs two migrations at once.
- **Storage:** `STORAGE_DRIVER=s3` (`storage/s3.ts`, AWS SDK v3, path-style, R2-compatible checksums), large files uploaded in parts. Tested against Adobe S3Mock in Testcontainers (pinned by digest); MinIO no longer publishes images.
- **Backups** (`backups/`): a pg-boss scheduled job (`BACKUP_SCHEDULE`, UTC), so exactly one instance runs it.
  - **Database:** `pg_dump` as the owner, custom format, leaving out the `sample` and `pgboss` schemas (migrations rebuild both; queued jobs can hold one-time links). The first restore test caught this: with only the queue's data left out, the restored queue had no version row and wouldn't start. Kept under `db/daily/` for 30 days; the first dump of each month is copied to `db/monthly/` and kept for 12 months.
  - **Uploads:** copied once each to `files/<key>` (keys never change), and kept.
  - **Failures:** two retries, 15 minutes apart. After the last, every active Administrator is emailed and the error is reported to error tracking.
  - **Restoring:** `raceorg backup-restore` restores in one transaction, puts back missing files, and re-runs the migrations.
  - **Tested locally** with the production image: a backup of the development database restored into a fresh database (see Deployment.md §6.3).
- **Error tracking** (`lib/error-tracking.ts`): Sentry's envelope format sent with `fetch`, with no SDK. It works with Sentry and GlitchTip.
  - **What it catches:** unhandled server errors (500s, uncaught exceptions) and backup failures.
  - **From the browser:** the web app sends route crashes and unhandled errors to `POST /api/v1/client-errors`, at most five per page load and rate-limited per address. The server forwards them, so browsers never contact a third party and the CSP stays `connect-src 'self'`.
  - **Privacy:** no names, email addresses, bodies or cookies are sent.
- **Existing reverse proxy:** the owner's test server already terminates HTTPS in nginx, so Caddy moved behind the `caddy` Compose profile. `env.example` turns it on with `COMPOSE_PROFILES=caddy`, so the Caddy path is unchanged. The app's port is published on `127.0.0.1:${APP_PORT:-3000}` only, because ports Docker publishes skip host firewalls like UFW. Compose checks every service's variables even when its profile is off, so `DOMAIN` can't be required in the file. Caddy's start command refuses to run without it instead. No code changes were needed: the app already expects a proxy in front of it for HTTPS (`TRUST_PROXY_HOPS`, Secure cookies, its own security headers).
- **`.gitignore` fix:** its `uploads/` and `backups/` lines matched folders of those names anywhere, so `apps/api/src/backups/` was silently ignored. The test deployment's rsync (which follows `.gitignore`) caught it. They now match only the local data folders at the root (`/uploads/`, `/backups/`).
- **Branch protection:** GitHub offers branch protection and rulesets for private repositories only on paid plans. Options: make the repository public (it is kept free of secrets and personal data for this), upgrade, or rely on CI and the owner-commits rule.

---

## Phase 13 — Security Keys, Self-Service Email Change, Password Managers and Help

**Goal:** members can sign in with a security key such as a YubiKey, change their own sign-in email, and use password managers on every password form. Administrators get an in-app user guide with context-sensitive help, and everyone gets a profile menu in the top bar. This is also the first update to the live site, and tests the update process.

**Tasks**
- [x] Update the requirements: FR-2.9 and TR-5.8 add security keys (WebAuthn/FIDO2) alongside TOTP; FR-7.5 adds self-service email change with verification
- [x] Security keys: register one or more keys on Profile, each with a name; remove a key (needs the password); sign in with a key as the second step (`@simplewebauthn/server` and `/browser`, MIT)
- [x] A key counts as two-step sign-in for "Administrators must use two-step sign-in"; recovery codes cover both methods; an Administrator's reset clears keys too
- [x] The sign-in second step offers whichever methods the person has set up
- [x] Page CSP and the production browser test still pass with WebAuthn
- [x] Self-service email change: enter the new address and your password; a one-time link to the new address confirms it; a notice to the old address, with no link; the change is audited; sessions elsewhere end
- [ ] **Password managers** (found on the test server, 2026-12-14; moved from the backlog):
  - [ ] **Wrong username detected:** Bitwarden saved the mobile phone number as the username. What Bitwarden's source shows:
    - When **filling**, it takes the nearest text, email or phone field before the password, skipping read-only fields on the first look (`findUsernameField` in its `autofill.service.ts`).
    - When **saving**, it uses only the fields it recorded as "filled by the user" (`userFilledFields` in its `autofill-overlay-content.service.ts`): a field holding a value when Bitwarden sets it up, or one typed into. A username-like field typed in the **same form as a new password** replaces the pre-filled email. That's why reordering the fields didn't help.
    - A hidden username field and `data-bwignore` were tried or ruled out. Hidden fields are never typed into, and `data-bwignore` only works if the person turns on a Bitwarden setting.
    - **Fix (owner's design):** accepting an invitation now takes two screens. Screen 1 has the read-only email and the two password fields; "Continue" checks the password (`POST /invitations/check-password`). Screen 2 has the profile: name, callsign, phone, contact sharing and, newly, a **required T-shirt size** (FR-3.7 updated; the sizes come with the invitation lookup). Screen 2 sends everything to `/invitations/accept` in one request, so an account never exists without its profile and no database change was needed. The password stays only in the page's memory. If the server refuses it at the end (e.g. it contains the name), the page returns to screen 1 with the reason. Each screen's heading takes focus when it appears.
    - **Result on the test server:** the phone number is no longer saved, but Bitwarden saved no username at all. A read-only, pre-filled email isn't something the person typed, so Bitwarden doesn't count it.
    - **Follow-up (2026-12-16, the owner's fallback):** screen 1's email is now an empty field the person types, with the invited address shown in its hint. The browser checks that the typed address matches the invitation, ignoring case and spaces, and `check-password` checks again (`EMAIL_MISMATCH`, on the email field). If the person is sent back to screen 1, the typed email is kept.
    - To be confirmed by the owner with Bitwarden.
  - [x] **Generated password doesn't fill: not a RaceOrg problem.** It failed in development too, so not because of the page CSP. A control test settled it: a plain HTML sign-up form with no scripts and no CSP, served from the owner's workstation, failed the same way. Bitwarden's menu took several seconds and showed "No items to show" there too, and Bitwarden's background logged `TimeoutError`s. So it was Bitwarden in the owner's browser, not our form. **Cause found:** an old RoboForm extension was still installed alongside Bitwarden. With it removed, Bitwarden's generated password fills both test forms. Our fields meet Bitwarden's new-password rules (`isNewPasswordField`, `setQualifiedAccountCreationFillType` in its source).
- [x] **User guide (Administrators only):** one long page at `/help` explaining how each part of the app works, with an anchor per major section and a table of contents; opened from **Help** at the end of the Administration list
- [x] **Context-sensitive Help button** in the top bar, beside the theme switch (Administrators only): opens the guide at the section for the current page
- [x] **Profile menu** in the top bar for everyone signed in: shows who is signed in, with **Profile** and **Sign out**
- [x] **Browser tab icon:** the VFO knob, amber on the dark panel (found missing on the test server)
- [x] Tests: API (registration and sign-in with a software key, replay, cloned-key counter, other site, other account; email change expiry, reuse, replacement and races), web, and browser (Chromium's virtual authenticator)
- [ ] Release through the update process in [Deployment.md](../Deployment.md) §4 (the test server): migrations on start; note anything learned

**Exit criteria**
- Both features work on the live site after a normal update; all tests pass.

**Notes**
- **Two-step state:** "on" means an authenticator app or at least one security key (`hasSecondFactor()` in `auth/mfa.service.ts`). Every place that used `totpEnabledAt` alone now asks that: sign-in, the Administrator requirement (`mfaSetupNeeded()`, now async), the settings check, the Users list and the reset.
  - Recovery codes are made when the first method is added and shown once. Adding a second method keeps them (the API returns an empty list).
  - Removing the last method turns two-step sign-in off and deletes the codes. An Administrator who must use it can't remove their last method.
  - "Turn off" became per-method removal: "Remove app" and "Remove" per key, each needing the password.
- **Security keys** (`auth/security-keys.ts`, SimpleWebAuthn 14):
  - "none" attestation; no user verification and no resident key, so a YubiKey needs only a touch and uses no passkey slot.
  - Only public keys are stored (`security_keys`, base64url). The signature counter is updated only if it hasn't changed meanwhile, so two sign-ins can't race the same answer.
  - Challenges work once: for adding a key, on the session row (5 minutes); for signing in, on the `mfa_challenges` row, which keeps its five-attempt limit for codes and keys together.
  - Origin and RP ID come from `APP_URL`. The development-mode browser tests' API now gets `APP_URL=http://localhost:5180`, the address the browser uses.
  - The browser library is loaded on demand. The production CSP needed no change.
  - API tests use `test/soft-key.ts`, a P-256 software key that builds real attestation objects and signatures, so the library's checks run for real. Browser tests use Chromium's virtual authenticator over the DevTools protocol.
- **Zod and the page CSP:** the owner saw a blocked `eval` in the console on the test server. Zod 4 probes for `new Function` to speed up validation; the probe is caught, but the browser reports a CSP violation each time. `src/zod-config.ts` (imported first in `main.tsx`) sets `z.config({ jitless: true })`. The production CSP test missed it because such violations reach only the page's `securitypolicyviolation` event, not the console; the test now listens for that event too.
- **User guide and Help:**
  - **The guide:** one page at `/help`, Administrators only (`RequireRole`), loaded on demand. Its text is `pages/help/guide-content.tsx` (`GUIDE_SECTIONS`), written from the code, the requirements and the decision log. Each section heading is the anchor; there's a table of contents and "Back to contents" links. Opening `/help#section` scrolls there and moves focus to the heading.
  - **Help button:** in the top bar, beside the theme switch, for Administrators only. `helpSectionFor()` maps the current page to a section (each race page to its own section; unknown pages to Getting started). A test checks that every mapped section exists in the guide. It opens a new tab, so a half-filled form isn't lost.
- **Profile menu:** in the top bar for everyone signed in (`layout/TopBarMenus.tsx`): callsign (or name) on the button; the panel shows name, email and role, with **Profile** and **Sign out**. It's a disclosure (`aria-expanded`), closed by Escape (focus returns to the button), a click outside, or choosing an item. The side navigation's user block and Sign out button moved into it. A phone-width browser check makes sure the top bar wraps instead of widening the page.
- **Tab icon:** `apps/web/public/favicon.svg` (the VFO knob in the dark-theme colors), with PNG copies for browsers without SVG icons (`favicon-32.png`) and for phone home screens (`apple-touch-icon.png`, 180 px, square; the phone rounds the corners). The PNGs were rendered from the SVG with Playwright's Chromium; redo them if the SVG changes.
- **Email change** (`auth/email-change.routes.ts`, `email_change_tokens`):
  - The link lasts 24 hours and needs a click on the confirmation page, because mail scanners open links.
  - It stops working if the account's email changed some other way since (the token records the old address).
  - Using it changes the email, records the audit entry with the person as actor, drops unused password-reset links (they went to the old address), and ends other sessions. The browser that confirms stays signed in if it was the same person's.
  - A clash with an address taken in the meantime gives 409.
  - The request reveals whether an address already has an account, to a signed-in member only (as the Administrator's edit does).

---

## Backlog

Could-have items and anything moved out of a phase. Pull items into a phase when there is time. Items built early are ticked in their phase and removed from here.

- [ ] iCalendar export and feed (C) (FR-9.4, TR-8.4)
- [ ] Prior years' reports for recurring stations (C) (FR-13.8); needs races linked year to year
- [ ] Summary reports: races per operator, volunteers per race (C) (FR-14.5)
- [ ] Import operators from CSV, sending invitations (C) (FR-16.2)
- [ ] Additional icons: GPS/APRS tracker, lantern, general app icons (Style Guide §5.3)
- [ ] VFO knob reused for stepping through calendar months
