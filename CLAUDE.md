# CLAUDE.md — HamComms

Project notes and decision log for HamComms. Read this first in every session.

## What HamComms Is

A secure, web-based hub for the volunteer amateur (ham) radio operators who provide communications at public events of every kind: foot races, bicycle rides, parades, emergency exercises and more. Operators find events and request to work them; Event Administrators and groups (teams and verified clubs) organize them: stations, requests, staffing, schedules, after-action reports and participation history. One public deployment (hamcomms.net) serves many groups, and nothing may be region-specific.

Version 1, called RaceOrg (one organization's races), is tagged `v1.0.0` on `main`. Version 2 is built on `next` by the plan in [Docs/ImplementationPlan.md](Docs/ImplementationPlan.md).

## Key Documents

| Document | Purpose |
|---|---|
| [Docs/Requirements.md](Docs/Requirements.md) | Functional and non-functional requirements (`FR-x.y`, `NFR-x.y`) |
| [Docs/TechnicalRequirements.md](Docs/TechnicalRequirements.md) | Stack, architecture and engineering standards (`TR-x.y`) |
| [Docs/UIStyleGuide.md](Docs/UIStyleGuide.md) | Colors, type, icons, components, the VFO knob, Tailwind setup |
| [Docs/Hosting.md](Docs/Hosting.md) | Hosting options and costs |
| [Docs/ImplementationPlan.md](Docs/ImplementationPlan.md) | Phased build plan with task checklists: **the current state of work** |
| [Docs/policies/](Docs/policies/) | Drafts of the terms of use, privacy policy and Event Administrator agreement |
| [Docs/archive/](Docs/archive/) | Version 1's implementation plan (Phases 0–13), kept as a record |

## Working Agreements

- **The owner makes all git commits.** Do not run `git commit`, `git push`, `git tag` or anything that rewrites history unless the owner explicitly asks in that conversation. Commits happen at the end of each phase. When a phase is ready, say so and suggest a commit message.
- **Keep the plan current.** As tasks are finished, tick them in [Docs/ImplementationPlan.md](Docs/ImplementationPlan.md), update the phase status table, and add details under the phase's *Notes*.
- **Record decisions here.** Any decision about scope, architecture, libraries, conventions or design goes in the [Decision Log](#decision-log) below, with the date and the reason.
- **Requirements are the source of truth.** If implementation reveals a gap or conflict in the requirements, raise it with the owner and update the requirement documents. Don't silently diverge.
- **Follow the style guide.** Use only the `--ro-*` color tokens (no raw hex values in components), the shared UI components, and the accessibility checklist in [Docs/UIStyleGuide.md](Docs/UIStyleGuide.md) §10.
- **Work one phase at a time,** in the order of the plan, unless the owner decides otherwise.

## Stack Summary

- **Monorepo:** pnpm workspace with `apps/web`, `apps/api`, `packages/shared`. TypeScript with `strict` mode throughout.
- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form, Zod, and Radix UI or React Aria for accessible primitives.
- **Backend:** Node.js LTS, Fastify, Drizzle ORM, PostgreSQL 17+, pg-boss (job queue in PostgreSQL), Nodemailer with plain TypeScript email templates, Pino logging, Swagger UI for API docs.
- **Auth:** server-side sessions in HttpOnly cookies (no JWTs), Argon2id password hashing, invitation-only accounts.
- **Testing:** Vitest, React Testing Library, Testcontainers (real PostgreSQL), Playwright, axe-core.
- **Deployment:** Docker image; planned hosting on Render (web service + PostgreSQL) with Cloudflare for DNS and R2 storage.

## Repository Layout

```
apps/web/          React frontend: src/components/ui/ (design system), layout/, pages/, theme/, lib/api.ts; e2e/ holds Playwright tests
apps/api/          Fastify backend: src/{config,app,server}.ts, db/, modules/<feature>/, email/, jobs/, storage/, scripts/; drizzle/ holds migrations
packages/shared/   Zod schemas, types, constants shared by web and api
Docs/              Requirements, plans, style guide
Docs/ui-assets/    Icons (production SVGs) and style guide reference images
tools/             Project scripts (license check, UI asset generator)
docker/            Development database init script; hamcomms.sh, the production image's entry point
deploy/            Self-hosting: compose.yml (app, PostgreSQL, Caddy behind the `caddy` profile), Caddyfile, env.example, reset-test-server.sh
Dockerfile         Production image; render.yaml is the Render Blueprint
.github/           CI workflow and Dependabot configuration
.vscode/           Launch configurations, tasks, recommended extensions
```

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start PostgreSQL and Mailpit (Docker), migrate, then the API (:3000) and web app (:5173) with live reload |
| `pnpm services:up` / `pnpm services:down` | Start or stop the Docker services only |
| `pnpm check` | Everything CI runs: type-check, lint, formatting, tests, license check. **Run before declaring work done.** |
| `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm format` | Individual checks; `pnpm format` fixes formatting |
| `pnpm build` | Build all packages |
| `pnpm test:e2e:prod` | Builds everything, then runs the browser tests against the production server (bundled API serving the built web app, strict page CSP) on :3100 |
| `pnpm test:e2e` | Playwright browser tests (desktop + phone, axe incl. color contrast). Needs Docker services up and migrated; re-seeds test users; starts its own API on :3100 (high sign-in rate limit) and Vite on :5180 proxying to it, so `pnpm dev` can keep running |
| `pnpm db:migrate` | Apply migrations as the owner role, install job-queue tables, grant the app role |
| `pnpm db:generate --name <name>` | Create a migration from schema changes (`apps/api/src/db/schema/`) |
| `pnpm db:reset` | Recreate the local database volume (re-runs `docker/postgres/init-dev.sql`) and migrate |
| `pnpm db:studio` | Browse the local database |
| `pnpm db:seed` | Development test users (all `@hamcomms.test`, password `radio-check-one-two`) and sample events: "Ridgeline 100K" (stations, docs, Coordinator and Organizer) and "Desert Sky 50K" owned by `eventadmin1`, "Canyon Rim 50" by `eventadmin2`. `admin` and the `eventadmin`s have two-step sign-in (secret printed by the seed; recovery codes `<name>-code-01`…`-40`). Re-run any time; refuses in production |
| `pnpm admin:invite <email>` | Create an Administrator invitation and print its link (first Administrator on a new install) |
| `pnpm email:test [address]` | Queue and deliver a test email (view in Mailpit) |
| `pnpm backup:now` / `pnpm backup:restore [list\|latest\|<date>] [--yes]` | Run a backup now; list or restore backups. Need `BACKUP_DRIVER` and `pg_dump`/`pg_restore` (in the production image as `hamcomms backup-now` etc.) |
| `pnpm check:licenses` | Fail if any dependency's license isn't AGPL-3.0 compatible |
| `pnpm --filter @hamcomms/<api\|web\|shared> <script>` | Run a script in one package |
| `python3 tools/generate_ui_assets.py` | Regenerate the style guide reference images and icon files from the color tokens in the script |

Component gallery: http://localhost:5173/dev/gallery (dev only). Mailpit web UI (captured email): http://localhost:8025. API docs: http://localhost:3000/api/docs. Database: app role `postgres://hamcomms_app:hamcomms_app_dev@127.0.0.1:5432/hamcomms`, owner `postgres://hamcomms:hamcomms_dev@…`.

VS Code debugging: see README "Debugging in VS Code". Keep `.vscode/launch.json` and `tasks.json` working as phases add apps or scripts.

### Development Machine Notes

- An older Node (v22) at `~/.local/bin/node` comes first on the PATH in non-interactive shells. Prefix commands with `export PATH=$HOME/.nvm/versions/node/v24.23.0/bin:$PATH` (or `nvm use`) so Node 24 and pnpm are used.
- Shells started before the owner joined the `docker` group can't reach Docker; wrap Docker commands as `sg docker -c "…"` in that case.
- Don't use `pkill -f` with a pattern that also matches your own command line (it kills the shell running it).
- API tests need Docker (Testcontainers). In a shell without the docker group, run them as `sg docker -c "…pnpm test"`.
- VS Code: debug configs that need a server to be ready use `serverReadyAction`, not a background `preLaunchTask` with a problem matcher (that approach was unreliable with Vite). A leftover Vite process blocks a new one; ask the owner to stop it (killing their processes is blocked for Claude).

## Conventions

- Reference requirement IDs in test names where a test proves a requirement, e.g. `it('FR-5.4 rejects a station that closes before it opens')`.
- Validation schemas live in `packages/shared` and are used by both the frontend and the backend.
- Store times as `timestamptz` (UTC); every event has an IANA time zone; display in the event's local time.
- Callsigns are stored and displayed in uppercase.
- Placeholder data uses `N0CALL`-style callsigns and `555-01xx` phone numbers, never real people's details.
- **API modules:** each feature lives in `apps/api/src/modules/<feature>/` with `<feature>.routes.ts` (Fastify plugin using `FastifyPluginAsyncZod`, Zod schemas for body/params/response) and `<feature>.repository.ts` (Drizzle queries). Dependencies (db, queue, storage) are passed in as plugin options from `buildApp`, not imported globally.
- **Errors:** throw `AppError` (or `notFound`/`forbidden`/`conflict`) from `apps/api/src/lib/errors.ts`; the error handler produces `{ error: { code, message, fields? } }`.
- **Tables:** use the helpers in `apps/api/src/db/columns.ts` (`id()`, `timestamps`, `archivedAt()`, `timestamptz()`). After changing a schema file, run `pnpm db:generate --name <name>` and commit the generated SQL.
- **New tables need no grant changes:** `pnpm db:migrate` grants the app role DML on all tables. Tables that need *fewer* privileges (e.g. the append-only audit log) must REVOKE in `grantAppPrivileges()` in `apps/api/src/db/migrate.ts`.
- **Background work:** add the queue name to `QUEUES` in `apps/api/src/jobs/queue.ts`; send email with `enqueueEmail()`, never directly.
- **Frontend components:** build screens from `apps/web/src/components/ui/` (import from its `index.ts`). New shared components go there, get a test with `expectNoAxeViolations()` (`src/test/axe.ts`), and a specimen in the dev gallery (`src/pages/dev/GalleryPage.tsx`).
- **Styling:** Tailwind utilities with the token colors (`bg-panel`, `text-accent-text`, `border-line`, …) and the custom utilities in `src/styles/app.css` (`label-caps`, `lcd`, `key-face`, `focus-ring`, `readout-glow`, `glow-box`, `knurl`, `rich-text`). Every interactive element gets `focus-ring`. Visible text must be part of a control's accessible name (WCAG 2.5.3): add extra screen-reader text with `sr-only`, don't replace it with `aria-label`. Put the separating space *outside* the hidden span (`Edit <span className="sr-only">{name}</span>`), or names run together ("EditRadio"); hide decorative symbols like ▲ with `aria-hidden`.
- **API calls** from the web app go through `api()` in `src/lib/api.ts` (errors become `ApiError` with `code` and `fields`), wrapped in TanStack Query hooks.
- **Route access (TR-5.10):** every route under `/api/v1` and `/api/dev` must set `config: { access: 'public' | 'authenticated' | 'admin' }`, or the server won't start. Inside handlers use `requireActor(request)` and the checks in `can` (`apps/api/src/auth/permissions.ts`); add new rules there and to the permission-matrix test.
- **Roles (Phase 15):** Event Administrators own events (`events.owner_id`) and run only those (`can.administerEvent`: cancel, copy, delete, archive, appoint Coordinators); event managers are the owner and the Coordinators (`can.manageEvent`); Administrators see every event, suspend and transfer, but don't edit (`can.superviseEvents`, `can.transferEvent`). Load an event for a change with `loadManagedEvent` or `loadAdministeredEvent` (`modules/events/events.service.ts`). Rights come from `roleStanding()` (`auth/standing.ts`, TR-5.20): `isAdmin`/`isEventAdmin` on the Actor and session are the rights in effect (role held, second factor set up, and for Event Administrators the current agreement accepted), never the raw columns. Upgrade, agreement and revocation routes are in `modules/event-admin/`; transfers, suspension and owner archiving in `modules/events/ownership.routes.ts`. Web: `src/lib/event-admin.ts`, `pages/events/ManagePage.tsx` (Events I manage), `pages/profile/EventAdminPage.tsx`; navigation sections come from `roleNavSections()` (`layout/nav.ts`).
- **Sign-in state** in the web app: `useSession()` (`src/lib/auth.ts`). Pages behind sign-in go under the `RequireAuth` route; role-limited pages wrap in `RequireRole`. After any sign-in or switch, call `useSetSignedInUser()` so other users' cached data is dropped.
- **Forms:** react-hook-form with `zodResolver` and the shared schemas; show server field errors with `applyServerErrors()`.
- **Requests to work:** API in `apps/api/src/modules/requests/` (`requestWindow()` decides what's allowed); web hooks in `src/lib/requests.ts` (`useMyRequest`, `useMyRequests`, `useRequestChange`), form in `src/pages/requests/RequestForm.tsx`. Calendar date math is in `src/lib/calendar.ts` (plain `YYYY-MM-DD` strings, UTC arithmetic).
- **Shifts:** every assignment has `startsAt`/`endsAt` within its station's window. Coverage is over time: use `stationSegments`, `stationGaps`, `stationLevel`, `onDutyAt` and `fitsCapacity` from `packages/shared/src/staffing.ts` (web wrappers in `pages/events/coverage-utils.ts`), never a head count.
- **Schedule:** `buildSchedule()` in `apps/api/src/modules/schedule/` is the one source for the schedule page, print, PDF (`schedule-pdf.tsx`, loaded on demand) and CSV (`toCsv()` escapes formulas). Hide screen-only controls in print with `print:hidden`.
- **Staffing:** API in `apps/api/src/modules/staffing/` (`staffing.service.ts` has warnings, gear coverage, `syncRequestStatus` and `lockStation`). Any change to assignments locks the station row first (TR-4.6) and calls `syncRequestStatus`. Web hooks in `src/lib/staffing.ts`; wrap assign/move in `withWarnings()` so FR-11.4 warnings get a confirmation. Coverage arithmetic (`hourlyCoverage`, `staffingLevel`) is in `packages/shared/src/staffing.ts`.
- **Archived events:** load an event for any change with `loadEvent(..., { write: true })`, `loadManagedEvent` or `loadAdministeredEvent`, so archived events, and events without an owner (FR-1.17), stay read-only (FR-15.6). New everyday lists must leave out archived events, users and reports.
- **Audit log:** call `recordAudit()` (`apps/api/src/lib/audit.ts`) for every create, update, delete, archive, unarchive, transfer, suspend and unsuspend of events, stations, assignments, invitations, accounts and roles, reports, settings and agreements, and for agreement acceptances (`accept`); inside the same transaction when there is one. Use `diff()` to record changed fields, listing only safe ones (never password hashes or tokens).
- **Event pages** live under `apps/web/src/pages/events/`; pages inside an event get it from `useCurrentEvent()` (`event-context.ts`). Changes go through `useEventChange()` (`src/lib/events.ts`), which refreshes the event and the event list. Event-local times: `utcToZoned`/`zonedToUtc` from `@hamcomms/shared`; display with `src/lib/format.ts`.
- **Uploaded files** go through the `storage` route option (`FileStorage`), never the file system directly; record metadata in the `files` table. Read uploads with `readUpload()` and serve them with `sendFile()` (`apps/api/src/lib/uploads.ts`). Event documentation files have `reportId` null; report attachments set it.
- **Reports and history:** API in `apps/api/src/modules/reports/` (`reportOptions`, `checkCanWrite`, `listReports` with full-text search) and `apps/api/src/modules/history/` (`historyOf`, attendance). Web hooks in `src/lib/reports.ts` and `src/lib/history.ts`.
- **Rich-text HTML** from the server is shown in a `rich-text` container (utility in `src/styles/app.css`); it must have been through `sanitizeRichText()` (`apps/api/src/lib/sanitize.ts`).
- **Role preview (FR-1.13):** the preview lives on the session; `auth/preview.ts` builds the previewed Actor (`actor.preview` is set). It is read-only: a new state-changing route that must still work during a preview needs `config.allowInPreview: true` (only preview, sign-out). Route modules get `switchableDb(db)` from `buildApp`, which reads the `sample` schema during a sample-data preview, so always use the `db` you are given; code that must see live data (like the preview routes) takes the real database explicitly. Sample data comes from `insertSampleData()` (`db/sample-data.ts`), shared with `pnpm db:seed`; `pnpm db:migrate` rebuilds the sample schema, so new tables appear there automatically.
- **Production build:** `pnpm build` bundles the API with esbuild (`apps/api/build.ts`) into flat `apps/api/dist/*.js` entries; new command-line scripts need an entry there and in `docker/hamcomms.sh`. Don't add code that finds files from `import.meta.dirname` except via `REPO_ROOT` (`config.ts`). Anything the browser loads must satisfy the page CSP in `plugins/web-app.ts` (no inline styles or `<style>` injection, no third-party origins); `pnpm test:e2e:prod` checks.
- **Storage drivers:** `FileStorage` has local-disk and S3 implementations (`storage/`); keys come from `newStorageKey()` and are checked with `checkStorageKey()`. Backups use `BackupStore` (`backups/store.ts`).
- **Backups and errors:** the daily backup is a pg-boss scheduled job (`backups/backup.jobs.ts`). Unexpected errors go to `ErrorReporter` (`lib/error-tracking.ts`); the error handler reports 500s, and the web app reports crashes with `reportError()` (`src/lib/report-error.ts`).
- **Two-step sign-in (FR-2.9):** an authenticator app (TOTP helpers in `auth/mfa.ts`), security keys (WebAuthn via SimpleWebAuthn, `auth/security-keys.ts`), or both. "On" means either method is set up: ask `hasSecondFactor()`/`mfaMethods()` in `auth/mfa.service.ts`, never `totpEnabledAt` alone. Recovery codes are made when the first method is added and removed with the last. Profile routes in `auth/mfa.routes.ts`; second step in `auth.routes.ts` (`/login/mfa` for codes, `/login/security-key` for keys). Two-step sign-in is required for Administrators and Event Administrators: `roleStanding()` (`auth/standing.ts`) withholds their rights until it is set up, and they can't remove their last method while they hold the role. WebAuthn's origin and RP ID come from `APP_URL`, so it must be the address the browser uses. API tests use a software key (`test/soft-key.ts`); browser tests use Chromium's virtual authenticator.
- **Sign-in email change (FR-7.5):** `auth/email-change.routes.ts`: a one-time link to the new address (`email_change_tokens`), a notice to the old one. The link stops working if the email changed meanwhile; using it ends other sessions and drops unused reset links.
- **User guide and Help (Administrators and Event Administrators):** the guide's text is `apps/web/src/pages/help/guide-content.tsx` (`GUIDE_SECTIONS`, one anchor per section), shown at `/help`. The top bar's Help button opens the section for the current page through `helpSectionFor()` (`pages/help/help-sections.ts`). When you add or change a page or feature, update its guide section, and map any new route there; a test checks every mapped section exists.
- **Top bar:** Help (Administrators), the theme switch and the profile menu (`layout/TopBarMenus.tsx`: who is signed in, Profile, Sign out). The menu is a disclosure button with a panel, not an ARIA menu.
- **Password managers:** every form with a password has a field with `autoComplete="username"` holding the sign-in email (a hidden one where the email isn't shown); new passwords use `new-password`, others `current-password`, codes `one-time-code`.
- **Tests that need data** use the helpers in `apps/api/test/helpers.ts` (`createTestApp`, `createUser`, `createEvent`, `createStation`, `giveEventRole`, `signIn`, `resetDatabase`, `tokenFromEmail`). `createEvent(db, name, ownerId?)` makes an owning Event Administrator when no owner is given (`null` for an ownerless, read-only event); `createUser` gives Administrators and Event Administrators an authenticator app (and Event Administrators the agreement) unless `secondFactor: false` / `agreement: false`; `signIn` starts the session directly when the account has two-step sign-in. Browser tests sign the seeded two-step accounts in with recovery codes, each claimed once per run (`claimRecoveryCode` in `e2e/helpers.ts`); web tests fake the API with `fakeApi()` (`src/test/fake-api.ts`) and render with `renderApp()`.

## Decision Log

Newest at the bottom. Add a row for every decision.

| Date | Decision | Reason |
|---|---|---|
| 2026-12-01 | Four roles: Operator, Race Coordinator (per race), Race Organizer (optional, read-only, per race), Administrator | Coordinators manage their own races without full admin rights; organizers can view staffing |
| 2026-12-01 | Accounts are invitation-only. Administrators invite any role; Race Coordinators invite Race Organizers for their own races | No open registration; keeps the member list controlled |
| 2026-12-01 | Callsigns are not validated against a license database | Owner decision; keeps it simple and works outside the US |
| 2026-12-01 | Contact sharing (phone and email) is opt-in, chosen during invitation acceptance and changeable later | Volunteer privacy |
| 2026-12-01 | Race Coordinators and Administrators always see full contact details of operators in their races; Race Organizers always see their race's Coordinators' contacts | They need to reach people; Coordinators are told when appointed |
| 2026-12-01 | After-action reports are readable by all operators, not by Race Organizers | Shared learning among volunteers |
| 2026-12-01 | Station required-gear lists are optional | Not every station has gear needs |
| 2026-12-01 | Archiving is manual, done by Administrators through the UI; nothing is archived or deleted automatically | Owner decision |
| 2026-12-01 | Stack: React + Tailwind frontend; TypeScript modular monolith on Node/Fastify; PostgreSQL | One language end to end, shared validation, low hosting cost; PostgreSQL is free (PostgreSQL License) |
| 2026-12-01 | Server-side sessions instead of JWTs | Immediate logout and deactivation; simple inactivity timeout |
| 2026-12-01 | Job queue in PostgreSQL (pg-boss); no Redis | Fewer services to host |
| 2026-12-01 | Hosting plan: Docker image on Render with Render PostgreSQL; Cloudflare for domain, DNS and R2 backups | Least maintenance for a volunteer group (~$14–27/month); Cloudflare Containers and GoDaddy rejected (see Hosting.md) |
| 2026-12-01 | UI design: "Amber Hybrid" (design canvas Direction D), dark mode amber-on-black plus a warm light mode, same tokens | Owner chose this from four directions |
| 2026-12-01 | The VFO knob tunes a time cursor across race day on the coordinator coverage screen; it supports mouse wheel, drag, keyboard and step buttons | Gives the signature control a real job |
| 2026-12-01 | The coverage waterfall shows one row per station (open window, brightness by staffing), not week-by-week history | Owner found the history version too much of a stretch |
| 2026-12-01 | Git repository on branch `main`; owner makes the commits at the end of each phase | Owner preference (development moved to `next` on 2026-12-16, see below) |
| 2026-12-01 | GitHub repository `sbman/RaceOrg` (remote `origin`), private for now; may be made public later | Owner decision. Keep secrets and personal data out of the repo so it can go public safely |
| 2026-12-01 | License: AGPL-3.0-or-later. Dependencies must be AGPL-compatible, enforced by `pnpm check:licenses` in CI | Owner chose AGPL-3.0; "or later" is the FSF's recommended form. The owner holds copyright and can relicense their own code |
| 2026-12-01 | TypeScript 6.0, not 7 | typescript-eslint supports TypeScript only up to 6.0; revisit when it supports 7 |
| 2026-12-01 | PostgreSQL 18 in development (TR-4.1 requires 17+) | Current stable release; longer support window |
| 2026-12-01 | `packages/shared` exports TypeScript source; no separate build step | Simpler workspace; Vite and tsx compile it directly |
| 2026-12-01 | Placeholder data never uses real people's details: `N0CALL`-style callsigns, `555-01xx` phone numbers | Privacy; the repo may become public |
| 2026-12-02 | Dependabot does not propose major upgrades of `@types/node`, TypeScript or PostgreSQL; those are upgraded deliberately | `@types/node` must match the Node version we run (24); TypeScript 7 breaks typescript-eslint; PostgreSQL majors need data migration and hosting support. Declined PRs #1–#3 |
| 2026-12-02 | Two database roles: owner (`raceorg`) runs migrations; app (`raceorg_app`) has data access only. `pnpm db:migrate` applies the grants | TR-4.11 least privilege; a compromised app can't alter the schema |
| 2026-12-02 | pg-boss tables in their own `pgboss` schema, installed by `pnpm db:migrate`; the app role has full use of that schema | pg-boss manages its own tables (e.g. per-queue partitions) |
| 2026-12-02 | Email templates are plain TypeScript functions (HTML + text), not React Email | React Email's packages were folded into one that bundles its CLI and preview server; too heavy for a few emails |
| 2026-12-02 | UUID v7 primary keys generated in the app (`uuid` package) | Keeps PostgreSQL 17 supported (built-in `uuidv7()` is 18+) |
| 2026-12-02 | API tests use Testcontainers (one PostgreSQL 18.7 container per run) and connect as the restricted app role | Real database behavior; privilege problems show up in tests |
| 2026-12-02 | Swagger UI at `/api/docs` outside production only | Handy for development; no need to expose in production |
| 2026-12-02 | VS Code launch configs and tasks are committed (`.vscode/`) | Owner wants one-click run and debug in the editor |
| 2026-12-02 | Development role switcher (TR-12.4–12.7), built in Phase 3: logs in as seeded test users through real sessions; dev builds only, behind `DEV_ROLE_SWITCHER=true` | Owner needs to test each role easily; real sessions keep permission checks honest; must never reach production |
| 2026-12-02 | Fonts self-hosted with Fontsource (OFL-1.1), not loaded from Google Fonts | No third-party requests; works with a strict Content-Security-Policy |
| 2026-12-02 | Gear icons loaded from `Docs/ui-assets/icons/` via vite-plugin-svgr | One source of truth for the icon files |
| 2026-12-02 | Theme preference in `localStorage` until Phase 4 adds it to the profile; inline script in `index.html` prevents a flash of the wrong theme | Must be allowed by hash in Phase 3's CSP |
| 2026-12-02 | Native `<select>` and number inputs instead of custom widgets; Radix UI / React Aria deferred until a dialog or menu is needed | Native controls are accessible on every device with no extra code |
| 2026-12-02 | Playwright layout/accessibility tests fake the API; full-stack journeys (from Phase 3) use the real one. Playwright checks color contrast (jsdom can't) | Fast, reliable browser tests; contrast verified in both themes |
| 2026-12-02 | Breached-password check uses Have I Been Pwned's range API (k-anonymity), failing open; no bundled password list | Checks real breaches; the common bundled list is 8.5 MB under a license that may not suit AGPL |
| 2026-12-02 | Session token stored only as a SHA-256 hash; per-session CSRF token in a readable cookie, echoed in `x-csrf-token` | TR-5.6, TR-5.13; a database leak can't be used to hijack sessions |
| 2026-12-02 | Sign-in lockout: 5 failures → 15 minutes; same error message whether or not the email exists | NFR-2.5 without revealing which addresses have accounts |
| 2026-12-02 | First Administrator created by `pnpm admin:invite <email>`, which prints an invitation link (reuses the normal acceptance flow) | NFR-3.6 with no separate password-handling code |
| 2026-12-02 | Minimal `races` table created in Phase 3 (name, dates, time zone, status); Phase 5 extends it | Coordinator and Organizer roles are scoped to races |
| 2026-12-02 | Callsign field: trimmed, upper-cased, 1–12 characters, no format check | Owner decision: no callsign validation |
| 2026-12-02 | API responses get a strict CSP (`default-src 'none'`); the web page's CSP (with the theme-script hash) is set when the API serves the web app in Phase 12 | API responses are data, not documents |
| 2026-12-02 | Full-stack browser tests run against the dev database and Mailpit; invited test accounts use `@e2e.raceorg.test`, cleaned by `pnpm db:seed` | Real end-to-end journeys without polluting the dev data |
| 2026-12-02 | Operators can't change their own sign-in email; Administrators can. Self-service change with email verification is in the backlog | Avoids lock-outs and address takeover without a verification step; narrows FR-7.5 slightly; owner confirmed admin-only is fine for now |
| 2026-12-02 | Contact visibility is one function, `can.seeContact` ('full' / 'shared' / 'none'), used by every screen that shows someone else's details | TR-5.11; the opt-in and role rules live and are tested in one place |
| 2026-12-02 | Gear categories are a database table seeded by a migration (with icons), managed by Administrators | FR-8.2, FR-8.6; replaces the planned organization setting |
| 2026-12-02 | Mailing address is a single free-text field | Works in any country (requirement 1.2: nothing region-specific) |
| 2026-12-02 | Signed-in users' theme comes from their profile; signed-out visitors' from the browser | Theme follows the person across devices |
| 2026-12-02 | License class: a list of U.S. classes (Technician, General, Amateur Extra, Advanced, Novice) plus "Other (non-U.S.)" free text; stored as text | Owner request; most members are U.S. licensees, but nothing may be region-specific |
| 2026-12-02 | Gear categories have an `isRadio` flag; bands, modes and power apply only to radio categories, enforced by the API | Owner request; those fields make no sense for batteries or canopies |
| 2026-12-02 | Bands are toggle chips from a fixed list (`GEAR_BANDS` in shared) stored as codes, plus a free-text "other bands" field | Owner request; consistent data that can be searched later, with room for anything unusual |
| 2026-12-02 | Added GMRS repeater (radio) and First aid kit gear categories with new icons | Owner request |
| 2026-12-02 | Gear description is optional; an item without one is named by its category (`gearItemName`). FR-8.2 updated | Owner request; for many items (a first aid kit, a canopy) the category says enough |
| 2026-12-02 | Station times are entered and shown in the race's time zone and converted with our own `Intl`-based helpers (`packages/shared/src/time.ts`), not a date library | Small and dependency-free; tested across daylight-saving changes |
| 2026-12-02 | Only Administrators cancel a race or un-cancel it; Coordinators change the other statuses | FR-4.1 gives cancelling to Administrators; FR-4.2 lets Coordinators edit details |
| 2026-12-02 | Race organizer contacts (FR-4.5) are visible to everyone who can see the race; linked Race Organizer logins are listed to race managers only | Operators in the field may need to reach the race director; logins are an access matter |
| 2026-12-02 | Copying a race copies contacts without their account links, and gives files their own stored copies; Coordinators and Organizer links are not copied | Access is granted per race on purpose; deleting one race's file must not affect another |
| 2026-12-02 | Rich text: TipTap in the browser (loaded on demand), `sanitize-html` on the server with a small allow-list | TR-2.9, TR-5.15; keeps the editor out of the initial bundle |
| 2026-12-02 | Uploads: type from content (`file-type`), plain text by extension only when the content is UTF-8 text; limit `UPLOAD_MAX_MB` (default 20); legacy .doc/.xls refused | TR-7.3, NFR-2.7; old binary Office formats can't be told apart reliably |
| 2026-12-02 | Station map links (FR-5.8, a Could) built now as a plain OpenStreetMap link | Costs one line; no map library or third-party requests |
| 2026-12-02 | One station per race can be Net Control (FR-5.9); marking another moves it rather than failing. New station numbers default to the lowest free number from 00 (FR-5.10) | Owner request; moving avoids an extra step when the plan changes; lowest-free fills the gap left by a removed station |
| 2026-12-02 | License check runs `pnpm licenses list --recursive` | Without it only the root package was checked (200 of 586 packages) |
| 2026-12-02 | Race calendar is our own month grid (an HTML table) plus list view, not FullCalendar | TR-2.8 allows an equivalent; a plain table is accessible and small, and we only need month and list |
| 2026-12-02 | New requests (and re-sending a withdrawn one) only while a race is Open for Requests; existing requests can be changed or withdrawn until the race starts, even after requests close. A race starts at its first station opening, or midnight on its first day | Reconciles FR-10.6 with FR-10.7; operators' plans change after staffing begins |
| 2026-12-02 | One request per operator per race; "Not available" is recorded as a request with no stations, gear or time window | FR-10.1 treats availability as the request; the Coordinator sees who declined |
| 2026-12-02 | The home page heading is "Mine" (assignments and requests), matching its navigation label | It now holds more than assignments |
| 2026-12-02 | Calendar view chosen with softkeys, not the rotary switch; `RotarySwitch` stays in the component library, unused | Owner: the knob didn't match the other screens' selection keys |
| 2026-12-02 | Requests have an explicit "Any station" choice (`anyStation`), alone or after listed preferences; a request needs a station or Any station. Station open hours are shown while choosing. FR-10.2 updated | Owner request: operators willing to work wherever needed say so, and need station times to check availability |
| 2026-12-02 | New station numbers stay lowest-free from 00 | Owner confirmed |
| 2026-12-02 | Race frequencies (FR-4.12) are their own list per race, edited by race managers (Administrators and that race's Coordinators), like stations; stored in Hz as integers; a repeater's frequency is its output plus a signed offset | Owner request. Coordinators already manage their race's details; integer Hz avoids rounding errors in MHz decimals |
| 2026-12-02 | ~~An assignment covers the station's whole open window~~ Replaced in Phase 8: assignments have their own hours (see below) | — |
| 2026-12-02 | Request status follows assignments: Assigned while the operator has one in the race, back to Pending when the last is removed; managers can mark a pending request Not Assigned (and undo) | FR-10.8 needs something to set Assigned and Not Assigned |
| 2026-12-02 | Assignment warnings (FR-11.4) are shown in the candidate list and enforced by the API: assigning with warnings needs `confirmWarnings`. Warnings: overlapping stations (any race, `tstzrange`), outside the stated time window, "not available", withdrawn | The manager sees why before choosing, and nothing slips through another client |
| 2026-12-02 | Withdrawing a request removes the operator's assignments in that race and emails the race's Coordinators | Otherwise a station would look staffed by someone who isn't coming |
| 2026-12-02 | Gear coverage (FR-6.4) counts the gear assigned operators offered in their request, by category and quantity; operators assigned without a request count as offering none | The request is where an operator says what they'll bring to that race |
| 2026-12-02 | Assignment emails (FR-11.6) go on assign, move and remove, and when station name, number, hours or location change, or race name, dates, time zone, venue or cancellation change. Documentation edits don't send email | Tells people what affects them without an email for every small edit |
| 2026-12-02 | Race Organizers see the coverage screen and the team read-only, with contacts by the usual rules; they don't see requests | Decision of 2026-12-01 ("organizers can view staffing"); requests are a staffing tool for managers |
| 2026-12-02 | Browser tests run their own API on port 3100 with a high sign-in rate limit; the Vite test server proxies to it (`API_PROXY_TARGET`) | The suite signs in more than 10 times a minute; the development and production limits stay at 10 |
| 2026-12-02 | Race softkeys are numbered in order of what the viewer can see; the operator's own request key is now "My request" (managers also have "Requests") | Up to nine sections; avoids two keys both called Request |
| 2026-12-02 | Assignments have their own hours (shifts) within the station's window; by default the station's hours cut to the operator's stated availability. A station is staffed when its slots are covered at every moment; capacity is checked by overlap, not head count. FR-11.2–11.4 updated | Owner request: operators with limited hours, and staffing the remaining time |
| 2026-12-02 | When a station's hours change, whole-window shifts follow the new hours, other shifts are cut to fit, and shifts left outside are removed (operator emailed) | Keeps shifts valid without silently stretching someone's hours |
| 2026-12-02 | Schedule access (FR-12.5) is `can.viewTeam`: race managers, the race's assigned operators and its Organizers. Contact details come from the same `can.seeContact` rules, enforced by the API's response schema | One rule for team and schedule; nothing extra leaks into print, PDF or CSV |
| 2026-12-02 | Printing uses one fluid layout with 12 mm margins and no fixed page size, black on white in any theme; the PDF (built-in Helvetica) lets the user pick Letter or A4, defaulting by browser locale | Fits both papers without two layouts; no font downloads |
| 2026-12-02 | The gear summary (FR-12.7, a Could) is part of the schedule for race managers | It reuses the staffing data, so it cost little |
| 2026-12-13 | One report per author per station (or per race, for race-level reports); plain-text sections, not rich text | FR-13.2 lists three free-text sections; plain text keeps reports easy to search and print |
| 2026-12-13 | Station reports by operators assigned to that station and not marked no-show; race-level reports by race managers; from race day in the race's time zone; never for cancelled races | FR-13.1, FR-13.3, FR-13.7 |
| 2026-12-13 | The report edit window is an organization setting (`reportEditDays`, default 14); attachments can be added or removed only within it | FR-13.4 "configurable period" |
| 2026-12-13 | Report search uses a generated `tsvector` column with English stemming (`to_tsvector('english', …)`) and a GIN index | TR-4.8; stemming finds "batteries" for "battery". The language setting is about words, not region |
| 2026-12-13 | History counts assignments in races marked Completed, except no-shows; Administrators add earlier races as free-text entries (race name, date, station, notes) that need not exist in RaceOrg | FR-14.1, FR-14.4: historical records predate the system |
| 2026-12-13 | Attendance is marked per shift once it has started, with a "Mark everyone worked" shortcut, on the race's Team page | FR-14.4 "after the race"; most people show up, so marking all at once saves time |
| 2026-12-13 | "Reports" is in the side navigation (desktop) and reached from Mine and each race on phones; the phone bottom bar keeps four items | Five items don't fit 360 px; Race Organizers never see Reports links |
| 2026-12-13 | Archiving a race sets only the race's flag; its stations, requests, assignments and reports are hidden and read-only through it | Unarchiving then restores everything exactly (FR-15.3) with no copying back; individually archived reports keep their own flag |
| 2026-12-13 | Administrators can open archived races read-only; everyone else gets "not found". Any change to an archived race is refused (409) | FR-15.4 "viewable by Administrators", FR-15.6 read-only |
| 2026-12-13 | The audit log stores the actor's name as it was, a label and the changed fields; the app's database role can't update, delete or truncate it | TR-4.10; entries stay readable when accounts change |
| 2026-12-13 | Audit coverage: races, stations, assignments (including attendance), invitations, accounts, reports, settings and history entries | FR-16.3 lists the first five; the rest are cheap and useful |
| 2026-12-13 | The organization logo is PNG, JPEG or WebP up to 1 MB, served publicly; no SVG. Email settings stay in the environment | NFR-3.5; an SVG could carry script; SMTP credentials are secrets (TR-5.18) |
| 2026-12-13 | Vite scans all source files for dependencies at startup (`optimizeDeps.entries`) | Lazy pages made Vite re-bundle and reload pages mid-test, the cause of the first-run browser-test flakes |
| 2026-12-13 | Phase 11 narrowed: no phone or browser testing by Claude (the owner tests on phones by hand), no load test, no additional seed data | Owner decision |
| 2026-12-13 | Administrator role preview (FR-1.13) in every build: live data uses the Administrator's own account with only the previewed role's rights; sample data uses made-up people. Previews are read-only and checked on every request | Owner request: see each role as it sees the app, in production too, without signing in as anyone else or risking changes |
| 2026-12-13 | Preview sample data lives in a `sample` PostgreSQL schema (a copy of every `public` table, rebuilt by `pnpm db:migrate`), read through an AsyncLocalStorage-switched database handle | Keeps sample and live data apart in one database with no extra hosting; no feature module needs to know about it |
| 2026-12-13 | The Administrator role can be previewed only with sample data | With live data it would be the Administrator's own view |
| 2026-12-13 | Two-step sign-in: TOTP (`otpauth`, MIT) with a QR code drawn as an SVG path (`qrcode`, MIT), 10 hashed recovery codes, a 5-minute challenge with 5 tries; secrets encrypted with `MFA_SECRET_KEY` when set | FR-2.9, TR-5.8; an inline SVG needs no image or script allowances in the page's CSP |
| 2026-12-13 | When Administrators must use two-step sign-in, one without it keeps Operator rights until they set it up, rather than being locked out; it can't be required by an Administrator who hasn't set it up | Avoids locking every Administrator out; the last-Administrator protection still holds |
| 2026-12-13 | Administrators can reset someone's two-step sign-in | Someone who loses both phone and recovery codes would otherwise be locked out for good |
| 2026-12-13 | `pnpm audit` runs in CI; development-only advisories are fixed with `pnpm-workspace.yaml` overrides | TR-5.17 |
| 2026-12-14 | The API serves the built web app in production (one origin), with a page CSP computed at start-up from the built `index.html`: inline-script hashes, `'wasm-unsafe-eval'` and `connect-src data:` for the PDF library, no inline styles | TR-1.6, TR-5.14; the decision of 2026-12-02 deferred the page CSP to here. The two PDF allowances can't run JavaScript or send data anywhere |
| 2026-12-14 | TipTap's injected `<style>` turned off (`injectCSS: false`), its rules moved to `app.css`; Vite doesn't inline fonts | Keeps `style-src 'self'` and `font-src 'self'` with no exceptions |
| 2026-12-14 | The API is bundled with esbuild for production; npm packages stay external, installed with `pnpm install --prod` | Plain JavaScript at run time, no TypeScript loader in production; the shared package needs no build step of its own |
| 2026-12-14 | Migrations run when the container starts, under a PostgreSQL advisory lock, and create or update the app role from `DATABASE_APP_PASSWORD`; `DATABASE_URL` may be derived from it | TR-11.5, TR-4.11; lets the Render Blueprint generate every secret it can and keep the least-privilege role without manual SQL |
| 2026-12-14 | S3 storage with the AWS SDK v3 (Apache-2.0), path-style addressing and checksums only when required | Works with R2, B2, AWS and others; R2 rejects the SDK's newer default checksums |
| 2026-12-14 | Backups run inside the app as a pg-boss scheduled job (pg_dump, custom format, the `sample` and `pgboss` schemas left out; migrations rebuild both), to a second bucket; uploads copied once each and kept; Administrators emailed after the last retry fails | TR-11.7–11.9 with no extra service or cron host; one instance runs each job; queued jobs can hold one-time links |
| 2026-12-14 | Error tracking without an SDK: Sentry's envelope format over `fetch`, optional (`ERROR_TRACKING_DSN`); browser errors relayed through `POST /api/v1/client-errors` | TR-11.13; works with Sentry and GlitchTip, adds no dependencies, and browsers never contact a third party (keeps `connect-src 'self'` and members' privacy) |
| 2026-12-14 | Recommended production: Render web service and PostgreSQL, Cloudflare DNS (DNS only, not proxied), R2 for uploads and backups; self-hosting with Compose and Caddy also supported | Hosting.md "least maintenance"; Render already terminates HTTPS, so a second proxy would only complicate client addresses |
| 2026-12-14 | Self-hosted Compose: Caddy is behind a `caddy` profile (on in `env.example`); the app's port is published on `127.0.0.1` for an existing reverse proxy such as nginx, documented in Deployment.md §4.2 | Owner's test server already runs nginx for HTTPS; no code changes were needed, only configuration |
| 2026-12-14 | S3 storage tests use Adobe S3Mock (Testcontainers, pinned by digest) | MinIO no longer publishes container images |
| 2026-12-14 | Security keys (WebAuthn) as a second two-step method beside the authenticator app, with SimpleWebAuthn (MIT); either method turns two-step sign-in on, and recovery codes cover both. Keys need only a touch (no PIN, no passkey stored on the key) | Owner request (YubiKey). The password stays the first factor, so user verification adds nothing; discouraging resident keys keeps YubiKey slots free |
| 2026-12-14 | Self-service sign-in email change: password, then a one-time link to the new address (24 hours) with a notice to the old one; the change ends other sessions. Administrators still change emails directly | Replaces the admin-only decision of 2026-12-02 (FR-7.5 updated). The link proves the new address works; the notice warns the owner if someone else is in the account |
| 2026-12-14 | Security keys are tied to `APP_URL`'s host name; moving domains means re-adding keys | WebAuthn binds keys to the site; documented in Deployment.md so the domain is settled first |
| 2026-12-14 | Accepting an invitation takes two screens: email and password, then the profile (with a required T-shirt size); one request creates the account at the end | Owner decision. Bitwarden saves as the username a username-like field typed in the same form as a new password, which on one screen was the phone number; the account still never exists without its profile |
| 2026-12-14 | An in-app user guide for Administrators: one page (`/help`) with an anchor per section, opened whole from Administration → Help or at the current page's section from a Help button in the top bar; the button opens a new tab | Owner request. A new tab keeps work in progress on the page being explained |
| 2026-12-14 | Profile menu in the top bar (who is signed in, Profile, Sign out) for everyone; the side navigation's user block and Sign out button moved into it. A disclosure, not an ARIA menu | Owner request; one place on every screen size. A disclosure of ordinary links needs no custom keyboard handling beyond Escape |
| 2026-12-15 | Browser tab icon: the VFO knob, amber on the dark panel, as SVG with PNG copies (32 px, and 180 px for phone home screens) | The signature control; reads at 16 px. One icon for both themes, since tab bars vary |
| 2026-12-16 | On the first screen of accepting an invitation, the person types their email; it must match the invited address (checked in the browser and by `check-password`) | Owner's fallback. With the email pre-filled and read-only, Bitwarden saved no username, because it only counts fields the person typed |
| 2026-12-16 | Version 1 (races only) tagged `v1.0.0` on `main`; the wider scope (volunteer communications at any kind of event) is built on the `next` branch, merged into `main` when ready. `main` gets only fixes the running server needs; version 1 will be retired, not maintained alongside | Owner decision: the scope grows to all kinds of events. CI runs on both branches |
| 2026-12-16 | Version 2 is renamed **HamComms** (domain hamcomms.net) and becomes a hub: any Event Administrator can organize events of any kind, and operators find and volunteer for events run by anyone | Owner decision: the scope grows from one organization's races to ham radio volunteer communications at any event |
| 2026-12-16 | Roles in version 2: today's Administrator becomes **Event Administrator** (the same powers, over only the events they create); a new **Administrator** runs the whole system; there can be many Event Administrators, and any member can upgrade their account to one | Owner decision |
| 2026-12-16 | Still invitation-only, plus a way to request an invitation, approved automatically where possible | Owner decision; the checks for automatic approval were decided the same day (below) |
| 2026-12-16 | Version 2 needn't upgrade version 1's database through migrations; if version 1 data must be kept, a one-time script moves it | Owner decision: one version 1 deployment with a few users. Version 2 can restart its migration history, which makes renaming races to events much simpler |
| 2026-12-16 | Groups (clubs, emergency communications units): Operators and Event Administrators join any number; a group can own events, which its Group Managers administer | Owner decision; an event mustn't be stranded when its creator leaves, and clubs run events together |
| 2026-12-16 | Upgrading to Event Administrator is self-service but needs two-step sign-in and acceptance of an agreement about handling others' contact details; Administrators need two-step sign-in too | Owner decision; strangers gain access to volunteers' contact details |
| 2026-12-16 | Invitation requests are approved automatically for U.S. callsigns found active in the FCC licence data with a matching name, or when any member vouches for them (any country); everything else goes to Administrator review | Owner decision (a hybrid of a licence check and vouching). Narrows the 2026-12-01 decision not to validate callsigns: only the request check uses the licence data |
| 2026-12-16 | A public landing page lists upcoming events as non-specific summaries (type, region, month, positions, gear needed), with no names, places, frequencies or people | Owner decision: show visitors what they could join without exposing event details |
| 2026-12-16 | Requirements 2.0 keeps version 1's requirement IDs where the requirement carries over; new areas are FR-17 (groups) to FR-21 (privacy) | Tests cite the IDs |
| 2026-12-16 | Public summaries show no event name, group or exact date (month and year only); after-action reports are read by the event's team, managers and group, and can be shared with everyone; only Event Administrators create groups | Owner confirmed Requirements 2.0 open questions 1–3 |
| 2026-12-16 | Licence check: live lookup at callook.info (free, no key, FCC data), with a weekly import of the FCC's `l_amat.zip` as the backup; neither answering sends the request to vouching or review | Owner preference for a live lookup. callook.info publishes no rate limits or terms and is volunteer-run; our volume is one lookup per request, and the backup covers outages and its weekly updating window |
| 2026-12-16 | Geocoding with Nominatim, from the server, under its usage policy: 1 request a second for the whole app, identifying User-Agent, cached results, OpenStreetMap attribution, no type-ahead search, no bulk lookups; the service address is configurable | Owner approved. Free, no key, keeps browsers off third parties; the policy forbids autocomplete, so places are looked up on submit |
| 2026-12-16 | Distance search with PostgreSQL's `cube` and `earthdistance` extensions (GiST index on `ll_to_earth`), not PostGIS | Owner approved. Standard contrib modules, available on Render and in the official image; enough for "within N km" |
| 2026-12-16 | Group-only events: yes. Any member may invite directly (10 a week); members can vouch or invite only once their account is 14 days old; a closed account's reports stay under "Former member" | Owner answered Requirements 2.0 open questions 4–7 (6 changed from the proposal: a 14-day wait) |
| 2026-12-16 | A group becomes a verified **club** only after an Administrator confirms with the club's representative, through contact details from an independent public source, that the club is involved; club names and callsigns are protected | Owner decision: stops people using a club's name for recognition |
| 2026-12-16 | Data retention policy with Administrator tools: events due for archiving 12 months and removal 5 years after they end (history kept as short entries), dormant accounts after 3 years, audit log 3 years; nothing is removed without an Administrator starting it | Owner decision: data must eventually expire, under Administrators' control. Replaces the 2026-12-01 "never deleted automatically" rule for events (FR-15.2) |
| 2026-12-16 | Draft terms of use, privacy policy and Event Administrator agreement in `Docs/policies/`, for the owner's review; published texts live in the database with versions | Open question 8. They need checking by someone qualified before launch (minimum age, liability, GDPR if non-U.S. members) |
| 2026-12-16 | Version 2 plan: Phases 14–22 on `next`, building on version 1's code (rename first, then roles, events, groups, invitation requests, search and public page, privacy and retention, hardening, go-live); version 1's plan moved to `Docs/archive/` | Phase numbers continue so commits stay unambiguous; the rename alone first, so broken tests point at rename mistakes rather than new features |
| 2026-12-16 | Phase 14 rename done by script (case- and camelCase-aware), with version 2's migrations restarted as a generated baseline plus one gear-category seed; verified by comparing the old and new schemas statement by statement | Mechanical and checkable; a fresh baseline keeps the history readable (TR-4.14) |
| 2026-12-16 | The `--ro-*` color tokens keep their names | Internal names used throughout the styles and style guide; renaming gains nothing |
| 2026-12-16 | "Tracking system" is now "tracking method" (`tracking_method`), still optional | FR-4.6 in Requirements 2.0: not every event tracks participants |
| 2026-12-17 | Event ownership is a nullable `events.owner_id`; giving up or losing the Event Administrator role sets it to null, which makes the event read-only (`EVENT_NO_OWNER`) until an Administrator transfers it. Phase 17 adds a group owner with a check that never both | FR-1.17, TR-4.5; read-only rather than deleted keeps volunteers' history and lets an Administrator hand it on |
| 2026-12-17 | Every transfer to a person is an offer the recipient accepts, including Administrators' transfers; one open offer per event, a new one replacing it | FR-4.16 "who must accept"; nobody becomes responsible for an event, or visible to its Organizers, without agreeing |
| 2026-12-17 | Administrators see every event (including staffing and the team, read-only), suspend and transfer, but don't edit events, appoint Coordinators or invite Event Organizers unless they manage the event; to run events they upgrade to Event Administrator too | FR-1.19; the roles are independent (FR-1.2) |
| 2026-12-17 | The "Administrators must use two-step sign-in" setting is removed: two-step sign-in is always required for Administrators and Event Administrators (`roleStanding()`), and their last method can't be removed while they hold the role | FR-2.9 in Requirements 2.0 makes it mandatory; replaces the setting of 2026-12-13 |
| 2026-12-17 | The Event Administrator agreement is stored as versioned rich-text HTML (`agreements`, `agreement_acceptances`), version 1 installed by a migration from the draft in `Docs/policies/`; accepting sends the version shown, and a new version pauses every Event Administrator's rights until they accept it | FR-1.15, NFR-3.5; the version check stops anyone accepting text they didn't see. The draft still needs the owner's review (Phase 20) |
| 2026-12-17 | Event managers can open the operator directory read-only, limited to operators who requested or work their events, without mailing addresses; Event Administrators can also appoint a Coordinator by exact callsign | FR-7.7, FR-8.5; searching all operators waits for Phase 19's opt-in search (FR-7.x), and callsigns are public anyway |
| 2026-12-17 | Seeded Administrator and Event Administrator accounts have an authenticator app with a fixed development secret and 40 recovery codes each; API test helpers start sessions directly for accounts with two-step sign-in | Two-step sign-in is mandatory for those roles; a TOTP code works only once per 30 seconds, too slow for parallel tests |
| 2026-12-17 | The email worker runs three workers polling every half second, one email per job | A burst of staffing emails delayed password-reset links by over 20 seconds with one job every 2 s; one job per email keeps retries from re-sending others |


## Open Items

- Branch protection on `main`: not available for private repositories on GitHub Free. The owner decides between making the repository public, upgrading, or relying on CI.

## Reference

- **Design canvas:** https://claude.ai/artifact/4fB7x1TiKuE9sR7H6QWFNC (Direction D is the approved design; private until shared).
