# HamComms — Implementation Plan (Version 2)

**Version:** 2.0 (Living document)
**Started:** 2026-12-16
**Related:** [Requirements.md](Requirements.md) (2.21) · [TechnicalRequirements.md](TechnicalRequirements.md) (2.6) · [UIStyleGuide.md](UIStyleGuide.md) · [Hosting.md](Hosting.md) · [policies/](policies/) · [CLAUDE.md](../CLAUDE.md)
**Version 1:** RaceOrg, tagged `v1.0.0`; its plan (Phases 0–13) is in [archive/ImplementationPlan-v1.md](archive/ImplementationPlan-v1.md).

This plan turns RaceOrg into HamComms: a hub where Event Administrators and groups organize volunteer communications at any kind of event, and operators find events to work. It builds on version 1's code rather than starting again: most of version 1 (stations, requests, staffing, schedules, reports, history, archiving, the design system, security and deployment) carries over, renamed and widened.

Each phase ends with working, tested software and a commit. It is a living document: tick tasks off as they're finished and add notes, decisions and new tasks under each phase as the work goes.

---

## How to Use This Plan

- **One phase at a time,** in order. A phase is finished when every task is ticked and its exit criteria are met.
- **Branch:** each phase (or feature or fix) is built on its own branch from `main` and merged by pull request once CI passes; `main` is protected and is what hamcomms.org runs. (Until go-live, version 2 was built on `next`, now retired.)
- **Commits are made by the project owner** at the end of each phase (see [Phase Workflow](#phase-workflow)).
- **Requirement IDs** (`FR-x.y`, `NFR-x.y`, `TR-x.y`) link each task to the requirement it satisfies. Requirements carried over from version 1 that need no change aren't listed; they must keep working, and their tests keep passing. Should-have items are marked **(S)** and may move to the [backlog](#backlog) if time is short. Could-have items start in the backlog.
- **Notes:** each phase has a *Notes* section for details found during the work. Project-wide decisions go in the decision log in [CLAUDE.md](../CLAUDE.md).
- **Phase numbers continue from version 1** (which ended at Phase 13), so commit messages stay unambiguous.

### Status Overview

| Phase | Name | Status |
|---|---|---|
| 14 | The rename: HamComms and events | Complete (`b57095a`) |
| 15 | Event Administrators and the system Administrator | Complete (`7e69ffb`) |
| 16 | Events of every kind: types, locations, drafts | Complete (`fd96bab`) |
| 17 | Groups and verified clubs | Complete (`06e098f`) |
| 18 | Invitation requests, vouching and the licence check | Complete (`68975a7`) |
| 19 | Finding events and the public landing page | Complete (`50d85fd`) |
| 20 | Privacy, policies, retention and account data | Complete (`17394f2`) except the owner's review of the policy drafts (to-dos in Phase 20) |
| 21 | Hardening and guides | In progress: built and tested; the owner's screen-reader check is open |
| 22 | Release process and go-live at hamcomms.org | In progress: repository tasks done; the owner's set-up and the Render set-up are next |
| 23 | Usage and plan limits | Complete (`56b9dfc`), live on hamcomms.org |
| 24 | Home page and panels | Complete |
| 25 | UI layout updates | Complete |
| 26 | Menus, status, passwords and clubs | Complete |
| 27 | Section keys for Home and Groups | Complete |
| 28 | Top bar on small phones | Complete |
| 29 | Helpers, self-assignment, organizer callsigns and CSV import | Built and tested; to be checked on hamcomms.org after deploying |
| 30 | Maps | Merged (PR #10, `c932c66`) and deployed; maps on at hamcomms.org from the R2 bucket; to be checked by the owner |
| 31 | Map data limits, overstaffing and R2 cost | Built and tested on branch `map-data-limits`; to be checked by the owner, then merged by pull request |

Status values: *Not started* · *In progress* · *Complete* (with commit hash).

### Phase Workflow

1. Mark the phase *In progress* in the table above.
2. Work through the tasks, ticking each one when done and tested.
3. Check the exit criteria: `pnpm check` passes, and the browser tests (`pnpm test:e2e`, and `pnpm test:e2e:prod` where the phase touches the production build) pass.
4. Update this plan (tasks, notes, status), the user guide's sections for anything changed (CLAUDE.md, "User guide and Help"), and record decisions in [CLAUDE.md](../CLAUDE.md).
5. **Commit on the phase's branch** (the owner, or Claude when asked), with a message such as `Phase 31: …`, push it and open a pull request into `main`; the owner merges it once CI passes, and Render deploys it.
6. Fill in the commit hash in the status table.

### Order and Dependencies

```
14 Rename ─▶ 15 Roles ─▶ 16 Events ─▶ 17 Groups ─▶ 18 Invitation requests ─▶ 19 Finding events ─▶ 20 Privacy and retention ─▶ 21 Hardening ─▶ 22 Go-live ─▶ 23 Usage and plan limits ─▶ 24 Home page and panels ─▶ 25 UI layout ─▶ 26 Menus, status, passwords and clubs ─▶ 27 Section keys for Home and Groups ─▶ 28 Top bar on small phones ─▶ 29 Helpers and imports
```

- Roles (15) come before everything else that's new, because every later permission check is written against them.
- Events (16) bring locations and regions, which groups (17), search (19) and the public page (19) need.
- Groups (17) come before invitation requests (18), because group invitations and club applications reference them, and before search, which filters by group.
- The public landing page waits for search (19), since both read the same event summaries.

---

## Phase 14 — The Rename: HamComms and Events

**Goal:** the same application as version 1, called HamComms and talking about events instead of races everywhere: code, database, API, screens, emails and documents. Nothing new is built in this phase, so any test that breaks shows a rename mistake.

**Tasks**
- [x] Product name: RaceOrg → HamComms in the app (wordmark, titles, page `<title>`, emails, PDF and CSV output, the user guide), README, CLAUDE.md (including "What RaceOrg Is"), and the documents in `Docs/` that are still current
- [x] Packages `@raceorg/*` → `@hamcomms/*`; scripts, imports, Vite and esbuild settings
- [x] Race → event in the database (tables, columns, constraints, indexes), the API (`/api/v1/races` → `/api/v1/events`, module `races` → `events`), the web app (routes `/races` → `/events`, pages, hooks, components) and shared schemas and constants
- [x] Roles: Race Coordinator → Event Coordinator, Race Organizer → Event Organizer (role values, labels, emails, guide); "race manager" → "event manager" in code and comments
- [x] Tracking system → tracking method, now optional (FR-4.6)
- [x] New migration history: replace migrations `0000`–`0018` with one baseline migration of the renamed schema (TR-4.14); the sample-data schema and grants rebuild as before
- [x] Names in operations: database and role names (`hamcomms`, `hamcomms_app`), cookie names, the theme's `localStorage` key, Docker image and Compose project, the `raceorg` command in the image (`hamcomms`), `render.yaml`, `deploy/` files, environment variable examples, `.vscode/` configurations
- [x] Seed data and browser tests renamed; seeded events keep their names ("Ridgeline 100K" is still a race, now an event of type foot race in Phase 16)
- [x] Test names keep their requirement IDs (the IDs didn't change)
- [x] The owner renames the GitHub repository (GitHub redirects the old address) and updates the local remote

**Exit criteria**
- [x] `git grep -i -E 'raceorg|race ?org'` finds only the archived plan, the decision log's history, the revision histories and the version 1 tag's notes; `git grep -w -i race` finds only places where a race really is meant (e.g. the "foot race" event type, seed data)
- [x] All tests pass; the development stack starts from a fresh database (`pnpm db:reset`)

**Notes**
- **How it was done:** a script replaced `RaceOrg`/`raceorg` with `HamComms`/`hamcomms` and race with event in every tracked text file, keeping case and camelCase (`raceId` → `eventId`, `loadRace` → `loadEvent`, `RACE_A` → `EVENT_A`), leaving words like "trace" and "brace" and the phrase "race condition" alone, and correcting "a event" to "an event". Then 42 files and folders were renamed (`modules/races` → `modules/events`, `pages/races` → `pages/events`, `race-context.ts` → `event-context.ts`, `docker/raceorg.sh` → `docker/hamcomms.sh`, …). The requirement documents, the policies, the archive and CLAUDE.md's decision log were left as written.
- **Browser event handlers** in three event pages were named `event`, which would have clashed with the renamed variables; they are now `e`.
- **Baseline migration:** `apps/api/drizzle/` now holds `0000_baseline.sql`, generated from the schema, and `0001_seed_gear_categories.sql`, the two version 1 gear seeds combined. The test helpers load the seed by its new name. Checked by applying version 1's 19 migrations and the new two to separate databases: after renaming, the schemas match statement for statement (169 each), apart from the organization name's default, which is now "HamComms"; the gear categories match row for row.
- **Tracking method:** the column, API field and labels are now "tracking method" (`tracking_method`, `trackingMethod`). It was already optional.
- **Operations names:** databases and roles `hamcomms` and `hamcomms_app`; the theme key `hamcomms-theme`; the image's command `hamcomms`; Compose project `hamcomms` in `deploy/`. On the test server a new deployment makes new volumes (`hamcomms_…`), so the old `raceorg_…` volumes can be deleted once version 1 is retired there. The local development containers are still named after the repository folder (`raceorg-…`) until the folder is renamed.
- **Kept on purpose:** the `--ro-*` color tokens (internal names, used in hundreds of places; renaming them gains nothing), the sample events' names, and test names (their requirement IDs didn't change).
- **Local set-up after pulling:** update `.env` from `.env.example` (database names and roles changed), then `pnpm install` and `pnpm db:reset`.
- **Map data passed through (owner decision, 2026-12-20):** an R2 custom domain needs hamcomms.org's DNS at Cloudflare, which the owner keeps elsewhere, so the app passes map data through from a private bucket: `MAP_TILES_S3_*` settings (all four together, checked at start-up), `S3Objects.getRange()` forwarding the browser's single byte range to R2, `GET /api/map-data/*` answering 206 with `content-range`, `accept-ranges` and a day's caching, only for the tile file, `fonts/` and `sprites/` (`isMapDataPath()`), 416 for other ranges. The browser address and the page CSP are the same as for a local file. Tested against S3Mock. `render.yaml` lists the four settings; Deployment.md §3.2a rewritten (private bucket, read-only token, no CORS); `MAP_TILES_URL` stays for a later move to a domain under Cloudflare's control.
- **Upload script:** `pnpm maps:download` (`tools/upload-map-data.sh --download-only`) downloads the latest Protomaps build to disk without asking for keys, resuming from the bytes on disk and keeping to the build already started, and checks its MD5 against the build list once (a `.checked` file remembers it). `pnpm maps:upload` then sends it with `tools/upload-pmtiles.mjs` (the API's AWS SDK): a multipart upload in 256 MB parts, four at a time, each with its Content-MD5, whose id is kept in `<file>.upload.json`, so running it again lists the parts the bucket has and sends only the rest; the object's size is checked at the end. Fonts (following symlinks) and sprites go with rclone (installed, or `rclone/rclone` in Docker) configured only through environment variables; `--stream` (`rclone copyurl`, not resumable), `--file`, `--assets-only`, `MAP_BUILD`. The upload was killed hard at part 36 of 103 and carried on to a byte-identical object in S3Mock; the download was interrupted twice against the real build and resumed each time. Tried against S3Mock with the Colorado extract, and the map journeys passed with the app passing that bucket through (and failed with it stopped).
- **Checks:** `pnpm check` passes with the same counts as before (375 API, 145 web, 21 shared tests); browser tests 47 passed in development (a first run hit the known Vite start-up reload, re-run clean) and 42 against the production build; the production image builds and contains the `hamcomms` command; the style-guide images regenerate identically.

---

## Phase 15 — Event Administrators and the System Administrator

**Goal:** today's Administrator splits into the Event Administrator, who runs only their own events, and a system-wide Administrator. Any Operator can become an Event Administrator after setting up two-step sign-in and accepting the agreement.

**Tasks**
- [x] Event ownership: every event has an owning Event Administrator (a group as owner comes in Phase 17); database rule of one owner per event (TR-4.5)
- [x] Permissions rewritten around ownership: `can` checks for own events, Coordinator scope and Administrator powers; the permission-matrix test extended to own event / someone else's event (FR-1.18, FR-1.19, TR-5.9, TR-5.12)
- [x] Versioned agreement texts in the database (site settings), with acceptance records (version, time); the Event Administrator agreement loaded from the reviewed draft (FR-1.15, NFR-3.5)
- [x] Upgrade to Event Administrator from the profile: checks two-step sign-in, shows and records the agreement, takes effect at once (FR-1.14)
- [x] Rights only with a second factor (and the current agreement): generalize `mfaSetupNeeded()` to Event Administrators and Administrators; two-step sign-in required for both (FR-1.16, FR-2.9, TR-5.20)
- [x] Giving up the role, and revocation by an Administrator with an emailed reason; events left without an owner become read-only until transferred (FR-1.17)
- [x] Transferring an event to another Event Administrator, who must accept; Administrators can transfer any event (FR-4.16)
- [x] Suspending an event, with an emailed reason, and lifting the suspension (FR-4.17)
- [x] Administrators: no event editing unless they are an event manager; can view every event (FR-1.19)
- [x] Event Coordinators appointed by the event's Event Administrators (FR-1.5–FR-1.7); manager notices (FR-1.12)
- [x] Contact visibility: event managers see contacts of operators in their events only; Administrators see all (FR-7.6, FR-7.7, TR-5.11)
- [x] Event Organizer invitations and links by event managers for their own events (FR-3.2, FR-3.10, FR-3.11)
- [x] Gear and operator lists: Administrators see everyone; Event Administrators see only operators involved in their events (operator search comes in Phase 19)
- [x] Navigation: "Events I manage" for Event Administrators; Administration split into system pages (Administrators) and event pages (Event Administrators)
- [x] Role preview: add Event Administrator; previews of Coordinator and Organizer keep working (FR-1.13)
- [x] Audit log: role upgrades, revocations, transfers, suspensions, agreement acceptances (FR-16.3)
- [x] Seed: two Event Administrators with their own events; the dev role switcher lists them (TR-12.4)

**Exit criteria**
- [x] An Event Administrator can run only their own events; an Administrator can manage accounts and suspend or transfer any event but not edit it; an Operator without two-step sign-in can't become an Event Administrator (API and browser tests)

**Notes**
- **Data:** `users.is_event_admin`; `events.owner_id` (nullable, `ON DELETE SET NULL`), `suspended_at` and `suspension_reason`; new tables `agreements` (versioned, kind `event_admin`), `agreement_acceptances` and `event_transfers` (one open offer per event). Migration `0002_event_admins` (generated) and `0003_seed_event_admin_agreement` (version 1 of the agreement, from the draft in `Docs/policies/`, without the draft notes and the contact-address placeholder). The `require_admin_mfa` setting is dropped. New audit actions: `transfer`, `suspend`, `unsuspend`, `accept`; new audit subject `agreement`.
- **Rights per request (TR-5.20):** `roleStanding()` in `auth/standing.ts` replaces `mfaSetupNeeded()`. The Actor and the session carry the rights in effect (`isAdmin`, `isEventAdmin`, `ownedEventIds`) plus `mfaSetupNeeded`/`agreementNeeded`; a banner tells the member what's missing. Without a second factor, or with an out-of-date agreement, an Event Administrator's own events are not theirs to run until they fix it.
- **Permissions:** `can.manageEvent` is now the owner or a Coordinator (Administrators are no longer event managers); `can.administerEvent` (owner only) covers cancel, copy, delete, archive and appointing Coordinators; `can.transferEvent` (owner or Administrator); `can.superviseEvents` (Administrators: suspend, see archived and suspended events); `can.createEvents`; `can.viewOperators`. Administrators keep a read-only view of staffing and the team. Event Organizer invitations need the inviter to manage every chosen event, Administrators included. The permission matrix now has six actors (Administrator, owner of A, owner of B, Coordinator of A, Operator, Organizer of A).
- **No owner (FR-1.17):** giving up the role (Profile) or revocation (Users, with an emailed reason) clears `owner_id` on the member's events and drops offers made to them; such events refuse changes with `EVENT_NO_OWNER` until an Administrator transfers them.
- **Transfers (FR-4.16):** `PUT/DELETE /events/:id/transfer` (owner or Administrator), `POST /events/:id/transfer/accept|decline` (the recipient, who must have Event Administrator rights to accept), `GET /events/transfer-offers`; emails to the recipient on offer and to the offerer and previous owner on the answer. Offers appear on **Events I manage** (`/manage`).
- **Suspension (FR-4.17):** `PUT/DELETE /events/:id/suspension` (Administrators), reason emailed to the owner; suspended events are left out of lists and return 404 for everyone but their managers and Administrators.
- **Archiving:** the owner archives and unarchives from the Overview (`PUT /events/:id/archived`); `GET /events?archived=true` lists the archived events they may open (all of them for Administrators). The Administrators' Archive page is unchanged.
- **Coordinators:** besides choosing from the operators involved in their events, an Event Administrator can appoint anyone by exact callsign (`POST /events/:id/coordinators`).
- **Operator directory:** event managers see, read-only, the operators who requested or work their events, without mailing addresses; Administrators still see and edit everyone.
- **Navigation:** a **Manage** section (Events I manage, Invitations, Operators, Help) for Event Administrators and Coordinators, and **Administration** for Administrators, which gains **Agreement** (publish new versions). The user guide and Help are open to Event Administrators, with new sections "Event Administrators" and "The Event Administrator agreement".
- **Role preview:** an Event Administrator role, with sample data (the sample `eventadmin1`, owner of the sample events) or live data (the events the Administrator owns, if any).
- **Seed:** `eventadmin1` (owns Ridgeline 100K and Desert Sky 50K) and `eventadmin2` (owns Canyon Rim 50). The seeded Administrator and Event Administrators have two-step sign-in: a fixed development authenticator secret and recovery codes `<name>-code-01`…`-40`. The role switcher signs in without the second step.
- **Tests:** API test helpers give role holders a second factor and the agreement, give every `createEvent` an owner unless told otherwise, and skip the second step in `signIn`; browser tests sign the seeded two-step accounts in with recovery codes, each claimed once per run. New API tests for upgrading, agreement versions, giving up and revocation, transfers, suspension and archiving; new web tests for the upgrade page, Events I manage, transfer and suspension controls and navigation; new browser journeys for the upgrade and a transfer between two Event Administrators.
- **Email worker:** three workers polling every half second (was one job every 2 s); a burst of staffing emails had delayed the password-reset email in the browser tests past their 20-second wait.
- **Checks:** `pnpm check` passes (481 API, 153 web, 21 shared tests); browser tests 49 passed in development (2 skipped) and 44 against the production build (7 skipped).
- **For the owner:** the agreement text is the unreviewed draft; Administrators can publish a reviewed version under Administration › Agreement (Phase 20 reviews all the policies). After pulling, run `pnpm db:migrate` and `pnpm db:seed`.

---

## Phase 16 — Events of Every Kind: Types, Locations, Drafts

**Goal:** events of any type, with a location the system understands (point and region), mobile stations, a Draft status so events stay private until they're ready, and a choice of who can see each event: Public or Invite only (Group comes with groups in Phase 17).

**Tasks**
- [x] Event types: a table managed by Administrators, seeded (foot race, bicycle ride, triathlon, parade, equestrian endurance ride, public-service event, emergency exercise, field day, other), with icons where the style guide has them (FR-4.13)
- [x] Draft status, visible only to event managers; Planned and later as before (FR-4.3)
- [x] Event location: address or place text, map point and region (country code, first-level division) (FR-4.3, FR-4.14)
- [x] Geocoding service module: Nominatim through the job queue, one request a second, identifying User-Agent, cached results, configurable service address, attribution shown with results (TR-13.6–TR-13.8, TR-13.7)
- [x] Place lookup in forms: look up on submit, pick from the matches, correct the region, or enter the region by hand when the lookup fails (TR-2.14, NFR-3.7)
- [x] Suggest the event's time zone from its location
- [x] Visibility setting on every event: Public (the default) or Invite only; the Group option arrives in Phase 17 (FR-4.18)
- [x] One visibility rule in the permission module, used as a database filter by every event list, calendar, count and request check, and covering the operators who keep access after it narrows (TR-5.21, FR-4.22)
- [x] Event invitations: invite existing members by callsign or email, or new people by email (an account invitation linked to the event, counting as vouching, limited to 50 a week per event manager by a new setting); withdraw while unanswered; the event shows as Invited for them; invitation list with statuses for event managers; emails (FR-4.20, FR-4.21)
- [x] "Keep off the public page" choice for Public events, stored now and used by the landing page in Phase 19 (S) (FR-4.23)
- [x] Mobile stations: route or area description instead of a fixed location (FR-5.11)
- [x] Copying an event keeps type, location and visibility, and links the copy to its original, for "earlier years" (FR-4.10)
- [x] Screens: event editor with type, location and visibility (three choices, explained in words); event header shows type, region and visibility; an Invitations page in each event for its managers; "Invited" in operators' event lists
- [x] Seed: events of several types in several regions and countries

**Exit criteria**
- [x] An Event Administrator creates a Draft event of any type at a looked-up location, sees its region, and opens it for requests; Nominatim's limits are respected (a test with a fake service checks the throttle and cache)
- [x] An Invite only event is seen and requested only by the operators invited to it (an existing member and a newly invited person), and narrowing a Public event leaves it visible only to those who already requested it (API and browser tests; permission matrix by visibility)

**Notes**
- **Data:** migration `0004_event_kinds_places_visibility` adds `event_types`, `event_invitations`, `geocode_cache` and `service_throttle`; on events the type, place (`location`, `latitude`, `longitude`), region (`country_code`, `region_name`, `region_code`), `geocoded`, `visibility` (`public` or `invite`; `group` comes in Phase 17), `public_listing` and `copied_from_id`; `stations.is_mobile`; two organization settings, `event_invitations_per_week` (50) and `invite_min_account_days` (14). `0005_seed_event_types` installs the nine types with fixed ids, gives existing events "Other", then requires a type. The status list gains Draft, now the default.
- **Event types (FR-4.13):** `/api/v1/event-types`; Administration › Event types adds, renames, reorders, retires and restores them, like gear categories. No icons: the style guide has none for event types.
- **Places (TR-2.14, TR-13.6–TR-13.8):** `places/` has the `Geocoder` interface, the Nominatim implementation (identifying User-Agent, 10-second timeout, region from `ISO3166-2-lvl4` and the state or province) and `lookupPlaces()`, which caches by normalized text for 90 days, keeps one call a second across processes by reserving a slot in `service_throttle` (TR-13.6 updated to say so), and adds each match's time zone with `@photostructure/tz-lookup` (CC0). `POST /api/v1/places/lookup` answers 503 `LOOKUP_UNAVAILABLE` when the service can't help; the form then asks for the region by hand. `GEOCODER_URL` picks the service, or `off`.
- **Event form:** kind of event; a Place section (address or place, **Look up place**, pick a match, which fills the country, region and map point and sets the time zone, with the OpenStreetMap attribution; country code, region and region code editable; optional latitude and longitude); status with Draft; "Who can see it" (Public, Invite only) and, for Public, the public-page choice. The header shows the kind, region, Invite only and Invited; the Overview shows the place, region, who can see it and earlier years.
- **Visibility (TR-5.21):** `can.viewEvent` and `visibleEventsWhere()` in `auth/permissions.ts`. The Actor now carries `requestedEventIds` and `invitedEventIds`. Drafts are seen by their managers and Administrators; Invite only events by managers, Administrators, linked Event Organizers and operators who are invited, requested or assigned (so narrowing keeps those who already asked). Event lists and report lists and filters use the filter.
- **Event invitations (FR-4.20, FR-4.21):** the event's **Invitations** page (managers): callsigns or email addresses, one per line; every line is checked first and nothing is sent if any can't be used; members are emailed; people without an account get a HamComms invitation that names the event (or the event is added to one already on its way), within the weekly limit and only from accounts old enough; statuses Invited, Requested, Declined, Withdrawn; withdraw while unanswered. Invited operators see the event marked Invited, with **Ask to work it** and **Decline** on its Overview.
- **Mobile stations (FR-5.11):** a Mobile switch; the place becomes "Route or area" and the map point is refused; stations show a Mobile tag.
- **Copies (FR-4.10):** keep the kind, place and visibility, start as a Draft, and link to the original; the Overview lists the earlier years the viewer can see.
- **Seed:** two more events: Harbour Lights Parade (British Columbia, Canada) and the Invite only Coastal Comms Exercise (England), to which `operator1` is invited; every sample event has a type and region.
- **Web app:** requests answered with a 4xx error are no longer retried (a page someone lost access to showed "Loading…" for seconds).
- **Tests:** API tests for the place lookup (cache, one call a second, unavailable service, the Nominatim request and parsing), visibility and invitations (Invite only, invited members and new people, the weekly limit and account age, withdraw and decline, narrowing, Drafts, reports), event types, the place and region fields and mobile stations; the permission matrix gains Draft and Invite only rows. Web tests for the place lookup in the form, the manual fallback, the Overview, the Invitations page, Event types and event lists. A browser journey for an Invite only event. `createEvent` in the API test helpers makes Planned, Public events of type Other; `test/event-fixtures.ts` holds web fixtures for new tests.
- **Checks:** `pnpm check` passes (512 API, 159 web, 23 shared tests); browser tests 50 passed in development (2 skipped) and 45 against the production build (7 skipped); the production image builds and its time-zone lookup works.
- **Owner's changes after the first review:** Administrators have every Event Administrator right (FR-1.20): `roleStanding()` gives them `isEventAdmin`, they appear among transfer candidates, giving up the Event Administrator role doesn't orphan an Administrator's events, and removing the Administrator role does when the person isn't also an Event Administrator (`orphanEvents()`). Places also record a county or district and a city or town (migration `0006_event_county_locality`; from Nominatim's `county`/`state_district` and `city`/`town`/`village`/`municipality`), editable in the form and shown as "city, county, state, country".
- **Checks after those changes:** `pnpm check` passes (514 API, 159 web, 23 shared tests); browser tests 50 passed in development and 45 against the production build.
- **For the owner:** after pulling, run `pnpm install`, `pnpm db:migrate` and `pnpm db:seed`. In development, place lookups go to the public Nominatim unless `GEOCODER_URL=off` is in `.env`.

---

## Phase 17 — Groups and Verified Clubs

**Goal:** members join groups; groups own events that all their Group Managers run; clubs are verified by an Administrator with the club's representative.

**Tasks**
- [x] Groups: name, type (team or club), description, region, optional logo, website and contact email (FR-17.1)
- [x] Creating teams (Event Administrators), Group Managers, at least one manager always (FR-17.2–FR-17.4)
- [x] Joining: open or by approval; leaving; removing members; Group Managers inviting existing members (S) (FR-17.5–FR-17.7, FR-17.6)
- [x] Group directory and group page: search by name and region; upcoming events; member list for members (FR-17.8, FR-17.9)
- [x] Group-owned events, run by all Group Managers; transferring events to a group (FR-17.10, FR-4.16)
- [x] Group visibility: limit any event to one group or club its Event Administrator manages, not only the owning group; members see it in lists, search and on the group page; joining and leaving change access at once; a deleted group's events become Invite only, with their managers emailed (FR-4.18, FR-4.19, FR-4.22, FR-17.11)
- [x] Contact sharing split into two choices: event teams and groups (FR-7.8–FR-7.10, TR-5.11)
- [x] After-action report access: event managers, assigned operators and the owning group's members; "share with all members" for Event Administrators (FR-13.5, FR-13.6)
- [x] Club applications: form, pending list, Administrator email (FR-17.16, FR-17.21)
- [x] Club verification: Administrator records who, how and when; optional confirmation link to the representative (S); approve, decline with reason, remove club status later (FR-17.17–FR-17.19)
- [x] Club names and callsigns unique; teams can't use a verified club's; club renames need approval (FR-17.20)
- [x] "Verified club" shown on the group and its events (FR-17.15)
- [x] Group emails to all members (S); emails when a group's event opens for requests (S) (FR-17.12, FR-17.14)
- [x] Administrators edit, suspend and delete groups (FR-17.13)
- [x] Permission matrix: group roles and visibility (TR-5.12); audit log entries (FR-16.3)
- [x] Seed: a verified club, a team, a pending club application

**Exit criteria**
- [x] A team runs a group-only event with two Group Managers; an Event Administrator limits their own event to a group they manage; a member who isn't in the group can't see either; a club application is verified and approved by an Administrator, and a team can't take the club's name (API and browser tests)

**Notes**
- **Data:** migration `0007_groups_and_clubs`: `groups` (kind team or club, region, website, contact email, club callsign, join policy, logo, verification, suspension; club names and callsigns unique among clubs), `group_members` (role member or manager; status active, pending or invited; event emails), `club_applications` (new club or change; representative; verification record; confirmation link; decision). On events: `owner_group_id` (one owner, a person or a group, never both), `visible_group_id` (Group visibility) and `reports_shared`. On users: `group_contact_sharing`.
- **Permissions:** the Actor has `groupIds` and `managedGroupIds` (only while Event Administrator rights apply, FR-17.3); `ownedEventIds` includes the events of groups the actor manages, so all Group Managers run a group's event. New checks `createGroups`, `manageGroup`, `superviseGroups`, `viewGroupMembers`; `viewEvent` and `visibleEventsWhere` include Group visibility; `seeContact` adds group sharing (FR-7.8 b); `readableReportsWhere` applies FR-13.5. "No owner" now means neither a person nor a group (`hasOwner()`); emails and lists of an event's Event Administrators use `eventAdministrators()`.
- **Groups API:** `/api/v1/groups` (directory with search by name or region, your groups), a group's page, members (names and callsigns; contact details of those who share with groups), joining (open or by request, with an email to the managers), leaving, approving, removing, making Group Managers (Event Administrators only; never the last one), inviting members by callsign, emailing all members (replies to the sender), the logo, the group's upcoming events, suspension and deletion by Administrators.
- **Events:** creating an event can make a group you manage its owner ("Run it as"); an owner can hand an event to a group they manage at once (`PUT /events/:id/owner-group`); Group visibility picks a group you manage; members who asked are emailed when a group's event opens for requests; the event's Event Administrator can share its reports with all members. Group-owned events show "Run by" the group, with "Verified club" for clubs.
- **Clubs:** applying for a new club creates the group as a team with the applicant as Group Manager; teams apply from their page; clubs ask for name or callsign changes the same way. Administrators are emailed, see Administration › Club applications, can send the representative a confirmation link (answered on a public page, `/club-confirmation`), and approve with a record of how they verified it, or decline with a reason. Administrators can remove club status later. A verified club's name and callsign can't be used by another group, and its managers can't rename it without approval.
- **Profile:** a second contact-sharing choice, with the members of my groups (also when accepting an invitation).
- **Invite-only groups (owner's change after the first review):** a third joining setting (migration `0008_group_invite_only`): only people a Group Manager invites can join, and the group is hidden from the directory, searches and its page for anyone who isn't a member, invited or an Administrator (`directoryWhere()`, `loadGroup()`).
- **Not done here:** inviting someone to HamComms and a group in one step (FR-3.13) moves to Phase 18 with the other member invitations.
- **Seed:** the verified Ridgeline Amateur Radio Club (eventadmin1; operator1, operator2 and coordinator members) with its members-only Club Field Day; the open team Front Range Volunteers (eventadmin2; operator3, operator4); Canyon Valley ARC with a pending club application.
- **Tests:** API tests for groups (starting, directory, joining, managers, invitations, member contacts, group-owned and group-limited events, handing an event to a group, event emails, messages, suspension and deletion) and clubs (application, confirmation link, approval with a verification record, protected names and callsigns, renames, declining, removing club status); report access rewritten for FR-13.5; the permission matrix gains group roles and Group visibility. Web tests for the directory, a group's page, a Group Manager's actions, a verified club, the Administrator's review, the confirmation page and Group options in the event form. Browser journeys for joining a club to see its members-only event, and an Administrator approving a club.
- **Checks:** `pnpm check` passes (554 API, 166 web, 23 shared tests); browser tests 52 passed in development and 47 against the production build.
- **For the owner:** after pulling, run `pnpm db:migrate` and `pnpm db:seed`.

---

## Phase 18 — Invitation Requests, Vouching and the Licence Check

**Goal:** people without accounts can ask to join; requests are approved by the FCC licence check, by a member vouching, or by an Administrator; members can invite people directly.

**Tasks**
- [x] Public request form: name, callsign, email, country, optional voucher and note; email confirmation link; unconfirmed requests deleted after 7 days (FR-18.1, FR-18.2)
- [x] Responses that never reveal an existing account or request; the email says what to do instead (FR-18.3, NFR-2.9)
- [x] Protection: rate limits per address and email, a bot trap field, no CAPTCHA (FR-18.11, TR-5.7)
- [x] Licence check module: callook.info live lookup through the job queue, identifying User-Agent, 10-second timeout (TR-13.1, TR-13.7)
- [x] FCC backup: weekly scheduled import of `l_amat.zip` into its own table (active licences: callsign, status, expiry, name), replaced in one transaction, left out of backups, can be switched off (TR-13.3, TR-11.7)
- [x] Choosing the source and the outcome: active, unexpired, name matched; backup when callook.info fails or is updating; otherwise on to vouching or review (FR-18.4, FR-18.5, TR-13.2, TR-13.4, TR-13.5)
- [x] Vouching: email to the named member, vouch or decline in the app, 14-day account age, response period (FR-18.6)
- [x] Administrator review queue: approve or decline with reason; outcome emails; waiting period before a new request (FR-18.7, FR-18.8)
- [x] Approval record on each account; request details deleted 90 days after the decision (FR-18.9)
- [x] Settings: FCC check on or off, voucher period, invitation limits, account age for vouching (FR-18.10, NFR-3.5)
- [x] Member invitations: any Operator 14 days or older, 10 a week, counted as vouching (FR-3.12)
- [x] Group Manager invitations that also join the group (S) (FR-3.13)
- [x] Terms of use accepted on the invitation's first screen, with the version recorded (FR-3.7, FR-21.2)
- [x] Audit log: requests, decisions, vouches (FR-16.3)

**Exit criteria**
- [x] A U.S. request with a matching active licence becomes an invitation without anyone acting; a request vouched for by a member does too; anything else reaches the review queue; with callook.info down the backup decides; with both down the request goes to review (tests with fake sources, and one browser journey)

**Notes**
- **Data:** migration `0009_invitation_requests`: `invitation_requests` (the request; status unconfirmed, checking, vouching, review, approved or declined; confirmation link; licence source, result and name; voucher and answer; decision and the invitation sent), `fcc_licences` (callsign, status, expiry, names; left out of backups' data). Users and invitations record `approval_method` (licence, voucher, invitation, admin) and `approved_by`; invitations can carry a `group_id` to join on acceptance. New settings: member invitations a week (10), licence check on, voucher response days (7), retry days (30), request retention days (90). Agreements gain a kind, `terms`; migration `0010_seed_terms_of_use` installs version 1 from the draft in `Docs/policies/`.
- **Licence check** (`src/licences/`): `createCallookSource` (VALID, INVALID or UPDATING; 10-second timeout; `HamComms/2.0 (+APP_URL)` User-Agent), `createFccSource` (unavailable when empty or over 7 days old), `checkLicence` falls through sources that can't answer, `namesMatch` (family name, and given name or initial; accents, punctuation and suffixes ignored; a double family name matches its last word). `loadFccZip` reads HD.dat (active licences) and EN.dat (licensee names) from `l_amat.zip` and replaces the table in one transaction. Settings `LICENCE_LOOKUP_URL` and `FCC_IMPORT` (on in production only, unless set).
- **Requests** (`modules/invitation-requests/`): the public form (`POST /invitation-requests`, always 202; the trap field and 3 a day per address quietly drop requests; asking again replaces an unconfirmed request, whose link stops working), the confirmation link, then a job: U.S. licence check → named voucher (emailed; answers on `/vouch`; an account under 14 days old, declining or not answering in 7 days sends it to review) → the review queue (`/admin/requests`, Administrators emailed). A callsign a member already has always goes to review and can't be approved. Existing members, open invitations (re-sent with a fresh link), pending and recently declined requests get the right email instead. Hourly maintenance expires late vouchers and deletes old requests; the FCC import runs Sundays.
- **Member invitations (FR-3.12):** any Operator 14 days old can invite Operators, 10 a week (Administrators unlimited); recorded as vouching (`approval_method = invitation`). The Invitations page is open to Operators ("Invite people" in the navigation and on Mine). Event Organizers can no longer list invitations.
- **Group invitations (FR-3.13):** a group's invite form takes callsigns or emails; emails without an account get a HamComms invitation that joins the group on acceptance, counted against the weekly event-invitation limit and needing a 14-day-old account.
- **Terms of use (FR-21.2):** shown on the invitation's first screen with an accept box; the version is sent with the account and recorded (`TERMS_CHANGED` if it changed meanwhile). Administrators publish new versions at Administration › Terms of use (the Agreement page with `kind="terms"`). Asking existing members to accept a changed version is Phase 20.
- **Audit:** requests (created), approvals (how), vouches and declines, and every step of deciding a request (owner's request after the first review): the licence check's outcome with each lookup (the callook.info address called and its answer, or the FCC copy's import date and what it found, or why a source couldn't answer), why a check was skipped, the voucher asked, too new, not a member or not answering, and why it went to review.
- **Seed:** Quinn Newcomer (VE7NEW) waiting for operator1 to vouch, and Pat Volunteer (N0REQ, a licence name mismatch) in the review queue.
- **Tests:** API tests for the licence sources (callook.info replies, the fallback, the FCC zip loader with a built zip and its 7-day limit, name matching), the request flow with fake sources (licence approval, mismatch, backup, both down, outside the U.S., check turned off, vouching, declining, late and too-new vouchers, Administrator approval and decline, waiting period, taken callsigns, same answers for members, invitations and pending requests, the trap and daily limit, single-use links, access), member invitation limits, terms acceptance and publishing, group invitations of new people. Web tests for the request form, confirmation, vouching (and the Mine notice), the review queue, operator invitations, terms on the invitation and the new settings. Browser journeys: a request (a Canadian licence, so nothing is looked up) confirmed by email, reviewed and approved; a member vouching.
- **Callsign changes (owner's request after the first review; FR-7.14–FR-7.16, Requirements 2.5):** migration `0011_callsign_changes`. Every change, by the member or an Administrator, is recorded (`callsign_changes`), audited and emailed to the account's address (`recordCallsignChange`, `modules/profile/callsign-changes.ts`). Earlier callsigns show as "formerly …" on the profile and the operator page, the operator search finds them, and a voucher named by an earlier callsign is asked when nobody holds it now (`formerHolder`). A member with a U.S. licence class has the new callsign checked from the job queue (`callsign.check`) like requests, with each lookup in the audit log and the result in the Administrators' Callsign history; it never undoes the change. A callsign given up is free at once (not held back: authorities reissue callsigns); the current holder always wins over an earlier one.
- **Found by the browser tests:** approving a request for an address that someone had invited meanwhile hit the one-open-invitation rule and failed; approval now re-sends that invitation. `pnpm db:seed` also clears invitations to seeded addresses. Jobs are shared by every server on the same database, so a running `pnpm dev` can take a browser test's request job; the journey uses a Canadian licence so nothing is looked up whichever server takes it.
- **Checks:** `pnpm check` passes (584 API, 177 web, 23 shared tests); browser tests 54 passed in development and 49 against the production build.
- **For the owner:** after pulling, run `pnpm db:migrate` and `pnpm db:seed`. In development the weekly FCC import stays off unless `FCC_IMPORT=true`; the live callook.info lookup is on unless `LICENCE_LOOKUP_URL=off`.

---

## Phase 19 — Finding Events and the Public Landing Page

**Goal:** operators find events by distance, region, type, gear and group; Event Administrators find operators who opt in; visitors see what they could join without seeing any event's details.

**Tasks**
- [x] Home location on the profile and at invitation acceptance: looked up with Nominatim, rounded to about 1 km, never shown to others (FR-7.11, FR-3.7, TR-4.13, NFR-2.11)
- [x] Miles or kilometres preference (S) (FR-7.12)
- [x] Distance search: `cube` and `earthdistance` extensions, GiST index, "within N" queries (TR-4.12)
- [x] Event search and filters: distance from home or a chosen place, region, dates, type, group, gear needed and "matches my gear", open for requests, positions still needed; results sortable by date. Results and counts go through the visibility filter, so Group and Invite only events reach only the people they include (TR-5.21, FR-4.23) or distance (FR-19.1, FR-19.2)
- [x] Starting view: open events near me, my groups' first (S) (FR-19.3)
- [x] Calendar shows only events visible to the member (FR-9.1)
- [x] Operator search for Event Administrators: opt-in only, by gear and distance from an event, no contact details; "invite to request" email sent by the system, which also makes them invited to the event (FR-4.20) (S) (FR-7.13, FR-8.5)
- [x] Public summaries: one function builds them, only for Public events not kept off the public page; public endpoints with their own response schemas; a test proves forbidden fields, and Group and Invite only events, never appear (FR-20.2, FR-20.3, FR-4.23, TR-3.10)
- [x] Landing page: what HamComms is, how to join, upcoming public summaries with filters (S), links to request an invitation and sign in (FR-20.1, FR-20.4, FR-20.5, TR-2.15)
- [x] Event managers preview their event's public summary (S) (FR-4.15)
- [x] Design review with the owner: the landing page's look in the Amber Hybrid style, and how search results read on a phone
- [x] Performance: search returns within 1 second with 1,000 upcoming events and 5,000 members (NFR-3.2)

**Exit criteria**
- [x] An operator finds open events within 50 miles that need gear they have; a visitor sees public summaries with no names, places or people; an Event Administrator finds only operators who opted in (API, browser and accessibility tests)

**Notes**
- **Data:** migration `0012_event_search` creates the `cube` and `earthdistance` extensions (as the owner role) and GiST indexes on `ll_to_earth()` of events' points and members' home locations (partial, where set), plus an index on `events.start_date`. Users gain the home location (label, point rounded to two decimals, country, region, county), `distance_unit` (null until chosen: the browser's locale decides) and `operator_search_opt_in` (off). A dump and restore of the development database was checked by hand with the new indexes (PostgreSQL 18).
- **Search** (`GET /events`, `listEvents` in `events.service.ts`): every filter of FR-19.1 (near home or a looked-up `lat,lng`, within km, region text over region, county, ISO code or country code, dates, types, owning group, gear needed, my gear, open, still needs operators), after the one visibility rule (TR-5.21). Summaries add `distanceKm`, `openPositions` and `gearNeeded`. Open positions are counted over time with `stationGaps()`: each station's largest shortfall at any moment, added up. Sorts: date, distance (unknown places last), and the starting view (FR-19.3): my groups' events, then open ones, then nearest. **Changed during testing:** the starting view first filtered to open events, which hid planned events from the people working or coordinating them; it now sorts instead of hiding. The calendar already used the filtered list (FR-9.1).
- **Profile:** Location and search section (look up, change or remove the home location; miles, kilometres or automatic; the opt-in). Accepting an invitation offers the same lookup, through `POST /places/lookup-for-invitation` (needs a valid invitation link, 10 a minute); it is optional there and everywhere (owner's decision; Requirements 2.6 rewords FR-7.11 and FR-3.7), since lookups can be unavailable and are off in browser tests.
- **Operator search** (`GET /operators/search`, FR-8.5): the event's Event Administrators only; opted-in, active operators with a home location within the distance (default 80 km), optionally with a gear category; name, callsign, county, region, distance, gear kinds and whether they're already involved. "Invite" uses the event invitations of FR-4.20. **Privacy fix found here:** the event invitation list showed the email address stored for members invited by callsign; it now shows an address only for people who aren't members yet.
- **Public summaries** (`buildPublicSummaries()`, the only builder; `GET /public/events` with its own response schema; `publicListingWhere()`): upcoming Public events kept on the public page, with an owner, not draft, cancelled, completed, suspended or archived. Fields: type, county, state, country (no town), month, days, stations, positions and open ones, gear names, requests open, and an opaque per-response key (not the event's id). Filters by region, type name and gear name. Managers preview it on the Overview with the reason it isn't listed (FR-4.15).
- **Landing page:** `/` shows the landing page to visitors (its own chunk, TR-2.15) and goes to Mine for members (`layout/HomeRoute.tsx`): what HamComms is, how to join, upcoming summaries with filters built from what's listed, each linking to Request an invitation.
- **Performance (NFR-3.2):** a test with 1,000 upcoming events (three stations each, gear, shifts) and 5,000 members: the slowest search took 58 ms on the development machine (all events, every summary computed), distance searches 12–41 ms, the public list 16 ms.
- **Seed:** home locations for operator1–5 and the coordinator around Colorado (operator1, 2, 4, 5 opted in); Canyon Rim 50 has a point.
- **Tests:** API tests for each filter, distance and sorting, open positions over shifts, visibility in search, the starting view, home rounding and removal, the home at acceptance, public summary fields and forbidden fields (by key and by value), what's listed, public filters, the managers' preview, operator search (opt-in, distance, gear, no contact details, access, a place needed) and the invitation list hiding members' addresses, and the performance test. Web tests for the events page (starting view, filters, distances, the home prompt), the profile's location section, the preview, finding and inviting operators, and the landing page. Browser journeys: an operator finds open events within 50 miles needing gear they have; a visitor sees summaries with no names, places or people; an Event Administrator finds only opted-in operators; the landing page in both themes.
- **Checks:** `pnpm check` passes (602 API, 186 web, 23 shared tests); browser tests 61 passed in development and 56 against the production build.
- **Design review:** done by the owner before committing.

---

## Phase 20 — Privacy, Policies, Retention and Account Data

**Goal:** the policies are published and accepted, members control their own data, and Administrators carry out the retention policy with their own tools.

**Tasks**
- [x] Terms of use and privacy policy as public pages, from versioned texts kept by Administrators; acceptance of a changed version at next sign-in (FR-21.1, FR-21.2)
- [x] Owner's fill-ins for the three policy drafts (Docs/policies), and version 2 of each published from Administration (2026-12-18); a review by someone qualified remains a possible to-do (below)
  - [x] Who runs HamComms: Scott Winn (W9ACW) and Jason Parr (KB3ERS)
  - [x] Contact email for privacy questions: the owner's address
  - [x] Service providers named: Render, Cloudflare R2, the email delivery service (unnamed), callook.info, Nominatim, Have I Been Pwned; PayPal for donations (no data sent). Namecheap (DNS only) left out
  - [x] Minimum age 13; members under 18 need a parent's or guardian's permission (the draft's wording, kept)
  - [x] Governing law: the State of California, USA
  - [ ] Possible to-do (owner, 2026-12-18): a check of all three texts by someone qualified, including GDPR if EU or UK members are expected
- [x] Download my data (S) (FR-21.3)
- [x] Close my account: profile, contacts, home location and gear removed; history and reports kept as "Former member"; sessions ended (S) (FR-21.4, TR-5.2)
- [x] Report an event, group or member to the Administrators (S) (FR-21.5)
- [x] Retention settings with the default periods (FR-15.9, NFR-3.5)
- [x] Retention view for Administrators: what's due for archiving, removal or closing; monthly summary email (S) (FR-15.10)
- [x] Bulk archive and bulk remove, with confirmation; removal turns worked assignments into history entries, then deletes rows in one transaction and files through the job queue (FR-15.11, FR-15.12, TR-4.15)
- [x] Removal notices to Event Administrators 30 days ahead (S); exemptions with a reason (S) (FR-15.13, FR-15.14)
- [x] Closing dormant accounts after a 30-day email notice (S) (FR-15.15)
- [x] Audit entries for removals and closings, names and counts only; the `hamcomms purge-audit` command as the owner role, and its monthly scheduled job where configured (FR-15.16, FR-16.3, TR-4.16)
- [x] Archiving by Event Administrators for their own events; archive view scoped to their events (FR-15.1, FR-15.4, FR-15.7)
- [x] Audit log view scoped for Event Administrators (FR-16.4); CSV exports of their events (S) (FR-16.1)
- [x] History: event managers see requesting operators' history (S); self-reported entries (S) (FR-14.3, FR-14.6)
- [x] Short-lived records expire on their own: sessions, tokens, invitation requests (FR-15.2)

**Exit criteria**
- [x] A removed event leaves no rows or files behind, and its operators still see it in their history; a closed account's reports read "Former member"; nothing is removed without an Administrator starting it (tests)

**Notes**
- **Data:** migration `0013_retention_and_privacy`: `member_reports`; on users `closed_at` and `closure_notice_sent_at` (and a closed account may have no callsign); on events `removal_notice_sent_at`, `removal_exempt_reason`, `removal_exempt_at`; retention settings (archive after 12 months, remove after 5 years, dormant after 3 years, audit 3 years, notice 30 days); history entries gain `event_type_name`, `region`, `self_reported`; audit entries gain `event_id` and `group_id`, and the actions remove, close and report; agreements gain the kind `privacy`. Migration `0014_seed_privacy_policy` loads version 1 from the draft, with the operator's name, contact and providers left general, and its tables turned into lists (the sanitizer doesn't allow tables).
- **Policies (FR-21.1, FR-21.2):** `/terms` and `/privacy` are public pages in a wide public frame, linked from the landing page, the sign-in pages and the profile. Administrators publish new versions at Administration › Terms of use and › Privacy policy. A member whose accepted terms are older than the current version has `termsNeeded`: the API refuses changes (403 TERMS_NEEDED, except accepting, signing out and closing the account) and the web app shows the new terms first (`/accept-terms`). Test helpers and the seed accept the current terms for the accounts they make.
- **Your data (FR-21.3–FR-21.5):** Profile › Your data: Download my data (a JSON file: profile with your own home location, gear, groups, requests, assignments, history, reports, agreements accepted), Close my account (with the password; blocked for the last Administrator or a group's only Group Manager), Report a member. Events and groups have "Report this … to the Administrators". Administrators are emailed and resolve reports at Administration › Reports from members.
- **Closing an account (FR-21.4, TR-5.2):** `closeAccount()` emails the address first, then, in one transaction, leaves owned events without an owner (FR-1.17), removes future assignments and requests, gear, groups, roles, sign-in methods, tokens and callsign history, and empties the row ("Former member", no callsign or contact details, no rights), ending every session. Worked assignments and reports stay. The audit entry has the name only.
- **Retention (FR-15.9–FR-15.16):** Administration › Retention lists events due for archiving, archived events due for removal (with their notice and the earliest removal date), events kept for reference (exempt, with a reason), and accounts due for closing (with notices and anything blocking). Archive, remove and close act only on the ticked records that are due, after a confirmation. Removal writes a history entry for each worked assignment (not no-shows) with the event's name, type, date, region and station, deletes the event and everything in it in one transaction, then deletes its stored files through the `files.delete` queue (retried); the audit entry has the name and counts. Jobs: nightly notices (removal notices to Event Administrators, closing notices to members; signing in clears a closing notice), a monthly summary to Administrators when anything is due, nightly expiry of ended sessions, used or expired reset and email-change links and two-step challenges. `purge-audit` (owner role) by hand, or monthly where `MIGRATION_DATABASE_URL` is set.
- **Event Administrators (FR-15.1, FR-15.4, FR-15.7, FR-16.1, FR-16.4):** the Archive (their events and reports only; bulk archive) and the Audit log (entries for their events and groups) under Manage; CSV downloads of an event (event, assignments, operators) on its Overview, through the same export scoped to the events they administer.
- **History (FR-14.3, FR-14.6):** event managers see the history of operators who asked to work their events (on the operator's page); operators add and remove their own "Self-reported" entries on My history; entries kept from removed events show the type and region.
- **Found by the browser tests:** the seed accepted the terms for every account but the two Event Administrators (made separately), so they were stopped at the new terms page; and two Administration links had landed under Manage. Both fixed; a web test now checks the Event Administrator's Manage section.
- **Tests:** API tests for the policies and the terms gate, downloading data, closing (and what's kept, blocked closings), member reports, each part of retention (archiving, removal waiting for its notice and leaving no rows or files with history kept, exemptions, dormant accounts and sign-in, nothing automatic, expiring short-lived records, purge-audit as the owner role), the audit log, archive and exports scoped for Event Administrators, and history for managers and self-reported entries. Web tests for the policy pages, the terms gate, Your data and closing, reports, the retention view, member reports, self-reported history and the navigation. The accessibility check covers the new pages.
- **Checks:** `pnpm check` passes (618 API, 195 web, 23 shared tests); browser tests 61 passed in development and 56 against the production build.
- **Open: the owner's review of the policies.** The drafts in `Docs/policies/` need the operator's name and contact, the service providers, the minimum age, and a check by someone qualified (GDPR if EU or UK members are expected). The reviewed texts are then published from Administration (terms, privacy policy, Event Administrator agreement).

---

## Phase 21 — Hardening and Guides

**Goal:** version 2 is secure, accessible and fast at hub scale, and documented for its new roles. (Version 1's data isn't moved.)

**Tasks**
- [x] Security review of everything new: public endpoints, request form, vouching, group and visibility checks, outside-service calls; the permission matrix complete (NFR-2.3, NFR-2.4, TR-5.12)
- [x] Owner's decisions on three findings of the security review (see Notes), all decided 2026-12-18
- [x] Accessibility pass on the new screens in both themes: automated WCAG 2.2 AA checks of every page, both themes (NFR-1.3, TR-9.2)
- [ ] Owner's screen-reader check of the key journeys: request to join, find an event and ask to work it, staffing, retention (TR-9.5)
- [x] Load check at the NFR-3.2 sizes with generated data (NFR-3.2)
- [x] Outside services fail safely: licence check and geocoding down, slow, or returning nonsense (NFR-3.7)
- [x] Sample data for role previews covers groups, clubs, Event Administrators and several event types (FR-1.13)
- [x] User guide (in the app) rewritten for Administrators and Event Administrators, with Help shown to both; mappings for every new page
- [x] Administrator Guide and Deployment guide updated for HamComms (`Docs/AdministratorGuide.md`, `Docs/Deployment.md`); Hosting.md updated for the hub (costs at hub scale, Nominatim and callook.info notes)
- [x] Decide with the owner whether version 1's data is moved at all: **no**, version 2 starts with an empty database and members are re-invited (owner decision, 2026-12-18), so no migration script is written

**Exit criteria**
- [x] `pnpm check`, all browser tests and the production-build tests pass; no serious or critical accessibility findings

**Notes**
- **Security review:** three read-only reviews (public endpoints and outside services; access checks; privacy, administration and sign-in), each finding traced through the code. Fixed, with tests:
  - **Contact details (high):** an event's assignment candidates (every member) showed everyone's email and phone to any event manager. They now show contact details only for people who asked to work, or are assigned to, that event (FR-7.7). Overlap warnings no longer name events the viewer doesn't manage ("Already working another event", TR-5.21).
  - **Club callsigns:** a club's licence matched a person's request by the words of the club's name, so a club callsign could be approved automatically onto a personal account. Club and entity licences now never match a person (they go to review).
  - **Request form:** the daily limit per address now covers every answer (a member's "you already have an account" email, a resent invitation), counted in `request_form_uses` by a hash of the address and kept a day; expired invitations are no longer revived, and approval replaces a lapsed one with a new Operator invitation (migration `0015_request_form_uses`).
  - **Two-step sign-in:** each try is claimed in one statement before the code is checked (parallel guesses can't exceed five), and wrong codes count towards the account lockout like passwords (NFR-2.5). Adding an authenticator app or a security key needs the password, like removing one. A password change or reset cancels a pending email change and open second steps; an Administrator's two-step reset signs the member out everywhere and emails them; an Administrator's change of someone's email cancels links sent to the old address.
  - **Revoking the Event Administrator role** now stands until an Administrator lifts it (**Allow Event Admin** on Users; `users.event_admin_revoked_at`, migration `0016_event_admin_revoked`; FR-1.17 updated).
  - **Smaller leaks:** an operator's profile no longer shows their home location to event managers (FR-7.11); the audit entry for inviting a member by callsign records the callsign, not their email; the Event Organizer list and linking are limited to organizers the manager already works with (linked to their events or invited by them); member invitations no longer tell non-Administrators which addresses have accounts (skipped silently, NFR-2.9); closing an account also clears notes on kept requests and the email on the invitation they accepted; report sharing of an archived event is read-only; "Mark everyone worked" audit entries carry the event; the club confirmation link works once, for 30 days, is rate-limited, and stops showing the applicant's name once decided; a refused place lookup no longer pushes everyone else's slot back; a malformed URL is a 404, not a 500.
  - **Permission matrix:** a test checks that `visibleEventsWhere` and `can.viewEvent` agree across every combination of status, visibility, suspension and kind of viewer, plus a contact row for people outside an event.
- **Open, for the owner (security review):**
  1. **Assigning anyone (FR-11.2):** an event manager can assign any member, even one who never asked to work the event, and the assignment then shows the manager that member's full profile and emails the member. On a hub, should assignment need a request or an accepted event invitation first? **Decided:** managers assign only people who asked to work the event (an invited member accepts by asking) and active members of the groups they manage or belong to; anyone else is invited first (owner, 2026-12-18; FR-11.2 updated). `assignableWhere()` (staffing.service.ts) decides it for the candidate list and the assign request (400 NOT_ASSIGNABLE); the staffing screen's **Show everyone** became **Include my groups**.
  2. **Inviting members to events and groups by email** tells the inviter whether the address has an account, and its name (and the answers differ for inactive or Event Organizer accounts). Making it opaque means treating every email line as a new person until they accept. Change it, or accept it as part of inviting by email? **Decided: left as is** (owner, 2026-12-18).
  3. **Timing:** password reset and the request form do more work for known addresses, so response times differ slightly. Accept, or move the work into a queued job so every answer takes the same time? **Decided: accepted** (owner, 2026-12-18).
- **Outside services (NFR-3.7):** callook.info and Nominatim replies are checked (Zod); malformed JSON, `null`, wrong types, unreadable expiry dates and out-of-range coordinates count as "no answer" (or the result is dropped), and a licence source that fails unexpectedly counts as unavailable. Both have 10-second timeouts.
- **Load check (NFR-3.2):** `pnpm test:load` builds 5,000 members, 1,000 upcoming events (8,000 stations, 15,000 requests, 200 groups) in its own test database and times the requests through the app. On the development machine: every event search 7–50 ms, the public page 15 ms, operator search 19 ms, the assignment candidates over all 5,000 members 83 ms; 250 searches sent at the same instant all finished in about 4 s (about 60 a second from one process). Not part of `pnpm test`.
- **Accessibility:** the automated checks cover every page in both themes, desktop and phone, with no findings. A screen-reader check needs a person.
- **Sample data:** already covered groups, a verified club, a club application, two Event Administrators and five event types (shared with `pnpm db:seed`); a preview test now checks it.
- **Guides:** the in-app guide's opening sections (roles, first steps) are updated for groups, requests to join, policies and retention, and the security changes; `/report` and `/accept-terms` map to Help sections. The Administrator Guide is rewritten; Deployment.md covers the outside services and the policies in the go-live checklist; Hosting.md is updated for hub scale (the FCC copy rules out the smallest database plans; email volume; Nominatim and callook.info).
- **Version 1's data** isn't moved (owner decision): TR-4.14 and Assumption 8 updated, and the migration script dropped.
- **About page and donations (owner request, before Phase 22; FR-20.6, FR-20.7):** a public `/about` page (what HamComms is; who makes it: Jason Parr, KB3ERS, whose idea it was, who wrote the requirements and tests; Scott Winn, W9ACW, who built it), reached from an About key with a new info icon in the top bar for members and an About link in the public and sign-in footers. A **PayPal donation link** setting (Administration › Settings, paypal.com or paypal.me only; migration `0017_donation_url`) shows a **Donate with PayPal** button on About, a plain link that opens PayPal in a new tab: no PayPal script, so the page CSP and members' privacy are unchanged. The info icon starts a set of general app icons (`Docs/ui-assets/icons/app/`, `AppIcon`, Style Guide §5.4). Public pages show **Back to HamComms** instead of **Sign in** to members. A **Thanks** section credits callook.info (U.S. licence lookups) and OpenStreetMap contributors (place data).
- **The local FCC copy is dropped (owner decision, 2026-12-18):** the weekly download of the FCC's licence file, its `fcc_licences` table (migration `0018_drop_fcc_licences`), the `FCC_IMPORT` setting and the `yauzl`/`yazl` packages are gone. callook.info is the only licence source; when it can't answer (down, slow, updating, or answering nonsense), the request goes to vouching or review, as before. FR-18.5 reworded; TR-13.3 withdrawn; TR-13.4 and TR-11.7 updated; the privacy policy draft names callook.info alone. Version 1 of the privacy policy in the database (migration `0014`) still mentions the FCC's data generally; the reviewed version replaces it.
- **Checks:** `pnpm check` passes (630 API, 195 web, 23 shared tests); browser tests 61 passed in development and 56 against the production build. The browser tests found that the profile had two fields labelled "Your password"; the security key's is now "Password to add a key".

---

## Phase 22 — Release Process and Go-Live at hamcomms.org

**Goal:** HamComms released through a repeatable process and running at hamcomms.org, with version 1 retired.

**Tasks — in the repository**
- [x] Release workflow: on a version tag, build the image for Intel/AMD and ARM, push to GitHub Container Registry, create a GitHub Release with the deployment package (Compose file using the published image, `env.example`, Caddyfile, `render.yaml`, deployment documents) and checksums. The published image is for self-hosting; hamcomms.org is built by Render from the repository (see Notes)
- [x] The app shows its version (for Administrators) and a link to the public source code on About and in the footer (AGPL §13)
- [x] Third-party licence notices: a list generated at build time of every package shipped in the API and the web app, with its licence and copyright notice, served by the app (for example `/licenses`, linked from About) and included in the image; the fonts' SIL Open Font License text served with the font files
- [x] Before the repository goes public: check the code and the whole git history for secrets, credentials, real people's data other than the About page, and anything else that shouldn't be published; add a README section on contributing (contributions under AGPL-3.0-or-later, and a contributor agreement if the owner wants to keep the right to relicense)
- [x] Owner's decision on the author email in the git history: **left as it is** (owner, 2026-12-18; option a)
- [x] Merge `next` into `main`; tag `v2.0.0` (done by Claude at the owner's request, 2026-12-18)

**Tasks — the owner's set-up** (accounts, money, DNS and secrets)
- [x] Render account and payment method; Render deploys the repository once it's public (simplest), or through Render's GitHub app before then
- [x] Connect Claude Code to Render's MCP server (`/plugin install render@claude-plugins-official`, or `claude mcp add --transport http render https://mcp.render.com/mcp` with browser sign-in), and choose the one workspace it may use
- [x] Domain hamcomms.org: DNS at Namecheap, the custom domain and HTTPS in Render's dashboard, `APP_URL` (security keys are tied to it, so members of the test server re-add theirs)
- [x] Email from hamcomms.org with SPF, DKIM and DMARC (TR-6.5); a test email arrived (2026-12-18)
- [x] Cloudflare R2: the uploads and backups buckets and their access keys
- [x] Secret values entered in Render's dashboard (SMTP, R2 keys, error-tracking DSN), never through Claude
- [ ] Uptime monitoring and error tracking accounts (TR-11.12, TR-11.13)
- [ ] Backups (done: `hamcomms backup-now` wrote to the R2 backups bucket, 2026-12-18) and restore tested: the restore runs `hamcomms backup-restore` in the service's shell, which Render's MCP doesn't offer (NFR-3.3, TR-11.10)
- [ ] First Administrator (done) and policies published (done); event types and gear categories checked
- [ ] Version 1 retired (its data isn't moved; members are re-invited)
- [x] Make the GitHub repository and its published image public (2026-12-18); branch protection on `main` (CI's `check` and `image` must pass, no force-push or deletion, administrators exempt) and private vulnerability reporting turned on. A downloads area on the site can link to GitHub Releases later

**Tasks — Claude, through Render's MCP server, with the owner's approval at each step**
- [x] Create the PostgreSQL database and the web service from `render.yaml` (or tool by tool, since Render's Blueprint tools are early access), building from the repository at `main`
- [x] Set the non-secret environment variables (`APP_URL`, S3 endpoints and bucket names, `SMTP_HOST`, `SMTP_FROM`), checking first whether updating replaces the whole set (it merges by default)
- [x] Trigger and watch deploys; read the logs until migrations and start-up are clean
- [x] Check it works: `/api/health`, a read-only query confirming the `cube` and `earthdistance` extensions and the app role, metrics after the first traffic
- [ ] Run the go-live checklist (Deployment.md §9) with the owner, ticking what can be checked through logs, metrics and read-only queries

**Exit criteria**
- [ ] hamcomms.org serves `main` at the `v2.0.0` tag, built by Render from the repository's Dockerfile, and the release workflow has published the same version's image; a new member can request an invitation, be approved, find an event and request it

**Notes**
- **Email working (2026-12-18):** the owner's test email didn't arrive, and the log couldn't say why: failed sends were retried silently, and the old test command reported only the job's state. Now the worker logs each failed send with the SMTP server's code and reply (no recipient or password), and `hamcomms send-test-email` sends directly and prints the server's answer (commit `f968b5c`, deployed automatically once Render was connected to GitHub). The cause was the sender: Claude's placeholder `SMTP_FROM` said `no-reply@hamcomms.org`, but the address the owner created is `noreply@hamcomms.org`; corrected, and the test email arrived. The first Administrator is set up, and version 2 of the terms, privacy policy and agreement are published.
- **Live at https://hamcomms.org (2026-12-18):** the owner filled in the settings (R2, email) and pointed Namecheap DNS at Render (bare domain `A` 216.24.57.1, `www` CNAME). Claude fast-forwarded `main` to `8971d0f` (the hamcomms.org change) and started the deploy by hand: pushes don't reach Render because it isn't connected to GitHub (the owner connects GitHub in Render's Git Deployment Credentials for auto-deploy). Migrations ran on first start; Render detected port 3000 itself. Read-only checks: PostgreSQL 18.7, `cube` and `earthdistance` installed, 19 migrations, `hamcomms_app` without superuser or role-creation rights and unable to delete audit entries, version 1 of the terms (naming hamcomms.org), privacy policy and agreement loaded, no users. The owner then closed the database's inbound IP rules (the app uses the private network); health stayed ok.
- **Client addresses on Render:** with `TRUST_PROXY_HOPS=1`, every request appeared to come from a Cloudflare address, because Render's edge runs on Cloudflare (whatever the DNS provider) in front of its load balancer, so the per-address rate limits were shared. Set to `2` (service setting and `render.yaml`); a tagged request now logs the real address, and a forged `X-Forwarded-For` is ignored. Deployment.md updated, including DNS providers other than Cloudflare. Scanners probing `/.env` and `/.git/config` within seconds of going live get the web app's page, not files.
- **Render set-up (2026-12-18):** workspace "HamComms". Blueprint `exs-dcipififngtc73efjr20` from `render.yaml` at `main` (auto-sync on), approved by the owner in the dashboard: database `hamcomms-db-33qj` (PostgreSQL 18, Oregon, Basic-256mb, 15 GB) and web service `hamcomms-33qj` (`srv-dcipm2ifngtc73eg12q0`, Docker, Starter). The dashboard's approval offered no place for the `sync: false` values, so Claude added every missing setting with placeholders (`APP_URL=https://hamcomms.org`, `SMTP_FROM`, and `REPLACE_ME` for the rest; the endpoint placeholders are deliberately invalid so the app can't start until they're replaced) without deploying; the owner fills them in on the service's Environment page. The first deploy built cleanly and stopped at the configuration check (as expected); Render's generated `MFA_SECRET_KEY` passed. Waiting for the email provider. The database's IP allow list is open to everywhere: close it after Claude's read-only checks.
- **v2.0.0 released (2026-12-18):** `main` fast-forwarded to `next`, tagged `v2.0.0`. The Release workflow's first two attempts failed at checkout (github.com refused connections for a few minutes while the repository was being made public); the third succeeded: image `ghcr.io/sbman/hamcomms:2.0.0` (also `2.0`, `2`) for linux/amd64 and linux/arm64, public (it inherited the repository's visibility), and the GitHub Release with `hamcomms-2.0.0.tar.gz`, `.zip` and `SHA256SUMS`.
- **Release workflow:** `.github/workflows/release.yml` on a `v*.*.*` tag: CI first (`ci.yml` is now also a reusable workflow), then a check that the tag matches the root `package.json` version, the image for `linux/amd64` and `linux/arm64` pushed to `ghcr.io/sbman/hamcomms` (tags `X.Y.Z`, `X.Y`, `X`; OCI labels with the AGPL licence), a smoke test (`pg_dump --version` in the image), and a GitHub Release with `hamcomms-X.Y.Z.tar.gz`/`.zip` (`compose.yml` rewritten to use the published image instead of building, `env.example`, Caddyfile, `render.yaml`, `LICENSE`, `docs/` with Deployment, Administrator Guide and Hosting) and `SHA256SUMS`. The Compose rewrite was tested locally (`docker compose config` is valid); the workflow itself first runs on the `v2.0.0` tag. Deployment.md §8a describes cutting a release.
- **Version and source:** the root `package.json` is now `2.0.0`, read by the API as `APP_VERSION` (bundled by esbuild) and shown to Administrators in the Settings page's heading. `SOURCE_CODE_URL` (default `https://github.com/sbman/HamComms`) is public in `/branding` and linked from About, the public and sign-in footers, and the bottom of the side menu; a modified copy sets its own (AGPL §13).
- **Licence notices:** `tools/third-party-notices.mjs` runs after the web build and writes `apps/web/dist/third-party-licenses.txt`: every production package of the API and the web app (351), with its licence, author, home page and its own licence files, including the fonts' SIL Open Font License. 30 packages ship no licence file; for those the file states the licence and author from the package. Served by the app (so in the image too) and linked from About; a production browser test checks it.
- **Pre-publication check:** no secrets, keys, tokens, credential files, real phone numbers, IP addresses or unexpected domains anywhere in the code or the history; only `.env.example` and project-wide VS Code settings are tracked. The one finding: **every commit's author and committer email is the owner's personal address**, which a public repository shows to anyone. Options: (a) accept it; (b) from now on commit with GitHub's no-reply address (`git config user.email <id>+sbman@users.noreply.github.com`, and "Keep my email addresses private" in GitHub's email settings), leaving past commits as they are; (c) also rewrite the past commits' email with `git filter-repo --mailmap` and force-push, which changes every commit id (tags `v1.0.0` and the phase commits included) and must happen before anyone else clones it. The README now describes HamComms as it is, credits its makers, and has Contributing (contributions under AGPL-3.0-or-later) and Reporting Security Problems sections.
- **Render's agent tools (2026-12-18):** Render offers an MCP server for coding agents (render.com/agents.md). Through it Claude can create web services (built from a repository, not image-backed) and PostgreSQL databases, apply Blueprints (early access), set environment variables, trigger deploys, read logs and metrics, and run read-only SQL. It can't manage custom domains, scale, roll back, open a shell, run one-off jobs or delete anything, and Render warns that secrets can reach the agent's context. So the owner keeps accounts, payment, DNS, the custom domain and secret values, and Claude does the service set-up and checks, each step approved by the owner.
- **hamcomms.org builds from the repository:** Render builds the image from the Dockerfile at `main` (as `render.yaml` already says), because the MCP tools can't create image-backed services. The release workflow's image in GitHub Container Registry is for self-hosting; both come from the same Dockerfile and tag.
- **Licensing (2026-12-18):** as copyright holder the owner isn't bound by the AGPL for his own code, and every production dependency has a permissive licence (MIT, Apache, BSD, ISC and similar; the fonts are under the SIL Open Font License), so nothing forces the repository public. The owner decided to make it public at go-live anyway, so that About's "free software" statement can be taken up and outside contributions can be accepted under the AGPL. The permissive licences still ask for their notices to travel with the code, and the web app sends code and fonts to every browser, hence the licence-notices task.
- **No FCC copy (2026-12-18):** dropping the local FCC licence copy (see Phase 21 notes) keeps the database small, so `render.yaml`'s `basic-256mb` plan is enough to start; move to `basic-1gb` as it grows.

---

## Phase 23 — Usage and Plan Limits

**Goal:** Administrators can see how much of the hosting plans HamComms uses, and are warned before a limit is reached, without HamComms holding any credential that can change the hosting.

**Tasks**
- [x] Limit settings with defaults for the planned services: database disk 15 GB (Render Basic-256mb), file storage 10 GB (R2's free tier, uploads and backups together), emails per month (empty until the owner enters the provider's limit), R2 Class A and Class B operations per month (1 million and 10 million, the free tier), and the warning level (80%) (FR-16.6, NFR-3.5)
- [x] Usage figures measured by the app: database size, uploads (from the `files` table), backups (a listing of the backup store), emails sent this month (a new monthly counter incremented by the email worker), and counts of members, events and groups; storage listings cached for an hour (FR-16.5, TR-13.9)
- [x] Optional Cloudflare R2 analytics: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ANALYTICS_TOKEN` (read-only account analytics), the month's storage and Class A/B operations from the GraphQL Analytics API, cached, failing safe; a route dependency with a fake in tests, never called by tests (FR-16.7, TR-13.10)
- [x] Administration › Usage: each figure against its limit, with a meter, the warning level marked, when it was measured, and a note where a figure isn't available; Render's CPU, memory and bandwidth left to Render's dashboard, with a link (FR-16.5, TR-13.11)
- [x] Warnings: a daily job emails Administrators once a month per figure when it first passes the warning level; the monthly summary includes the usage (FR-16.6, FR-15.10)
- [x] User guide section and Help mapping; Deployment.md (the token: how to create it with only "Account Analytics: Read", and the two settings); Hosting.md (the limits to watch)
- [x] Tests: the figures and the counter, the limits and warning level, the once-a-month warning, the R2 client with good, failing and nonsense answers, the page (including accessibility), and Administrators only

**Exit criteria**
- [x] On hamcomms.org, Administration › Usage shows the database, storage and email figures against their limits; a figure past the warning level shows the warning and sends one email; without a Cloudflare token the page still works and says R2 analytics aren't configured

**Notes**
- **Built (2026-12-18):** limit settings (migration `0019_usage`: `limit_database_gb` 15, `limit_storage_gb` 10, `limit_emails_per_month` empty, `limit_class_a_ops` 1,000,000, `limit_class_b_ops` 10,000,000, `usage_warn_percent` 80, all with checks), `email_month_counts` (the email worker's new `onSent` hook adds one per send; a counting failure is logged and never causes a resend) and `usage_warnings` (one row per figure per month). `measureUsage()` measures the database (`pg_database_size`), uploads (sum of `files.size_bytes`), backups (listing `db/` and `files/` in the backup store, cached an hour), emails this month and counts; `GET /api/v1/admin/usage` for Administrators. A daily job (06:20 UTC) emails Administrators once per figure per month past the warning level; the monthly summary (now "HamComms: monthly summary") lists the figures and is also sent when a figure is past the level.
- **Cloudflare R2 (optional):** `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ANALYTICS_TOKEN` (both or neither, checked at start-up). The client queries `r2StorageAdaptiveGroups` (the most each bucket stored this month, added up) and `r2OperationsAdaptiveGroups` (requests by action, sorted into Class A and B by Cloudflare's billing lists; deletes are free and not counted), with a 10-second timeout and every answer checked; failures show on the page and are retried at the next view. Tested only against recorded answers: the first real check is when a token is configured.
- **Page:** Administration › Usage, each figure in a panel with a 20-segment meter (`role="meter"`) that turns to the alert colour past the warning level, notes on how each was measured, and sections for Cloudflare, record counts, and where to find CPU, memory and bandwidth (Render's Metrics). Limits on the Settings page (Usage limits). Guide sections Usage and Settings › Usage limits; Deployment.md §8.4 (creating the read-only token).
- **Live (2026-12-18):** deployed (`56b9dfc`); the owner added the Cloudflare token and checked Administration › Usage on hamcomms.org. The warning email is covered by the tests; it wasn't triggered on the live site.
- **Checks:** `pnpm check` passes (638 API, 203 web, 23 shared tests); browser tests 61 passed in development (the accessibility check includes the Usage page) and 57 against the production build.

---

## Phase 24 — Home Page and Panels

**Goal:** members start on a Home page that shows everything current for them in one place, and related information is grouped in panels throughout the app.

**Tasks — panels**
- [x] `Panel` component in `components/ui` (Style Guide §6.11), based on the boxed look already used (for example around the Invitations page's form): section and item variants, optional heading and action, with a test (`expectNoAxeViolations`) and a gallery specimen; the owner looks at it in the gallery before it is applied everywhere (NFR-1.7)
- [x] Apply panels throughout: an audit of every page, putting each section and each item of a list of separate things in a panel where there isn't one yet, and moving today's boxes (about 70 `lcd` boxes on 52 of 93 pages) onto `Panel` so they all look the same; both themes, desktop and phone (NFR-1.7, NFR-1.2)

**Tasks — Home**
- [x] `/home` replaces `/mine` (Home in the navigation, page title and phone bar); `/mine`, `/mine/history` and `/mine/assignments/:id` redirect (`/home/history`, `/home/assignments/:id`); emails and in-app links updated; signing in lands on Home (FR-22.1)
- [x] API for Home: invitations the member sent and still open, of all three kinds (join HamComms, event, group), without members' email addresses; event and group invitations sent to the member and unanswered; events the member manages, upcoming, with operators still needed; groups with kind, role and, for Group Managers, waiting requests to join. One `GET /api/v1/home` (or a few small endpoints), every list filtered by the existing permission and visibility rules (TR-5.21) (FR-22.2, FR-22.4, FR-22.6, FR-22.7)
- [x] Home page, in this order: things to answer (invitations received, vouching), My assignments, Events I manage, My requests, Invitations I've sent, My groups, System status (Administrators only); each list up to five items with "See all", every item linking to its details; empty sections say what would appear and how (FR-22.2–FR-22.9)
- [x] User guide: "Mine" becomes "Home" throughout, a Home section, Help mapping for `/home`; README and docs updated
- [x] Tests: the API lists (including what other members must not see), redirects, the page for an Operator, an Event Administrator, a Group Manager, an Event Organizer and an Administrator, accessibility; browser tests updated for Home and panels

**Exit criteria**
- [x] Members land on Home, which shows their assignments, invitations received and sent, events they manage, requests and groups, each opening its details; old `/mine` links still work; panels group related information on every page in both themes; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built so far (2026-12-18):** `Panel` (`components/ui/Panel.tsx`: `section` = the `lcd` box with an `h2`, `item` = `bg-panel` with a `line-subtle` outline for things inside a section; a region named by its heading; gallery specimen). `GET /api/v1/home` (`modules/home/`): event and group invitations to the member not yet answered, upcoming events managed (via `listEventSummaries`, so "still needed" matches the event lists), open invitations sent of all three kinds (event invitations to members until they ask to work it, to new people while their HamComms invitation is open; join invitations not made for an event; group invitations, for which `group_members.invited_by` is new, migration `0020_group_invited_by`), and groups with role and waiting requests for Group Managers; members by name and callsign, never email. The API returns whole lists; the page shows five with **Show all** (the lists with no full screen elsewhere need it), plus **See all** links to Groups and Events I manage. `/home` replaces `/mine` (redirects for `/mine`, `/mine/history`, `/mine/assignments/:id`), Home in the navigation, signing in lands on Home, staffing emails link to `/home`; System status for Administrators only; the vouching notice doesn't wait for the Home data. Guide section "Home" (anchor `home`).
- **Panels applied across the app (2026-12-18, after the owner approved the look):** about 70 pages and parts in `pages/admin`, `pages/events` and the other page folders, by three agents working on separate folders, then reviewed together. Hand-made `<section>` + `<h2>` blocks became `<Panel heading>` with the same text; untitled blocks (filters, single forms, tables) became `<Panel as="div">`; cards in lists became item panels (`ReportCard`, `GearCard`, `HistoryList`, `EventCard`, stations, frequencies, requests, contacts, invitations, users, archived records…). The events folder's `Section` now renders a `Panel`, which converted every `<Section>` at once (event pages, the group page). `RequestForm` doesn't draw its own panel; it sits in the request page's `Section`. Left as they were: input fields, readouts, meters and the assignment display (display fields, §6.11), the coverage screen's instruments, the staffing panel's insides, the in-app guide (already framed; its h2 ids are the Help button's anchors), and the terms and agreement scroll boxes. A few headings that had a larger display style are now `label-caps`; the Overview's CSV region is named "Download as CSV" after its heading.
- **Found by the browser tests:** the narrower space inside panels made the Audit log's table scroll sideways, and its scroll area wasn't reachable by keyboard (WCAG); every table's scroll area is now focusable, with `role="group"` and the table's name. Section headings print black (`print:text-text`), as printouts are black on white in any theme.
- **Checks (with panels applied):** `pnpm check` passes (643 API, 206 web, 23 shared tests); browser tests 61 passed in development and 57 against the production build (two sign-in steps timed out once under load and passed on reruns).
- **Live (2026-12-18):** deployed (`be37a86`); the owner checked Home and the panels on hamcomms.org.
- Decided with the owner (2026-12-18): all three kinds of invitation sent; Home also keeps My requests, shows invitations received and events managed; System status for Administrators only; panels on Home and throughout the app; the address moves to `/home` with redirects. Defaults chosen by Claude, open to change: the section order above, five items per list, and waiting join requests shown to Group Managers.
- Panels: about 70 boxes on 52 of 93 pages already group content with the `lcd` look (the owner's example: the Invitations page). The shared `Panel` keeps that look and adds an inner variant for items within a section.

---

## Phase 25 — UI Layout Updates

**Goal:** navigation and pages organized the way members use them: Home first, one Events page with tabs, and a profile split into clear sections.

**Tasks — navigation**
- [x] Main navigation: Home, Events, Groups (operators), Reports (operators), Profile; phone bottom bar Home, Events, Groups, Profile (Home, Events, Profile for Event Organizers); Calendar and "Events I manage" leave the navigation; the Manage section keeps its other pages (Invitations, Operators, Archive, Audit log, Help) (FR-22.10)

**Tasks — Events**
- [x] Events page with three tabs on section keys (Style Guide §6.2), kept in the address (`/events?tab=mine|calendar|search` or paths, whichever fits the router best): **My Events**, **Calendar** (today's calendar page: month, list and Mine views), **Event Search** (today's Events page) (FR-19.5)
- [x] Opens on My Events, or on Event Search for a member with no events of their own; `/calendar` and `/manage` (and their query strings) open the matching tab; links and emails that point at them updated (FR-19.5)
- [x] My Events: upcoming events with the member's connection to each (manages, assigned, requested, invited, linked as Event Organizer), past events folded away; transfer offers waiting (from today's "Events I manage") and New Event for Event Administrators. An API list (or the existing event list with a filter) that respects the visibility rule (TR-5.21) (FR-19.6)

**Tasks — Profile**
- [x] Four sections on the section keys: Details (contact and operator details; Event Administrator), Gear, Location and search (home location, distance units, operator search), Security and data (sign-in email, password, two-step sign-in, Your data: download, close account, report a member); each with its own address (FR-7.17)
- [x] Details no longer shows the sign-in email (the read-only field and its out-of-date "ask an Administrator" hint go; Administrators editing someone still change it there) (FR-7.18)
- [x] The Event Administrator card: members who already have the rights (the role, or Administrators by FR-1.20) see that they have them and a link to the role's page, not "Become an Event Administrator" (FR-1.21)

**Tasks — guide and tests**
- [x] User guide and Help mappings (Events tabs, profile sections, navigation), README and the style guide's phone layout (§8)
- [x] Tests: navigation per role (side menu and phone bar), the Events tabs and their addresses and redirects, My Events contents per role (including what others mustn't see), the profile sections and their addresses, the Event Administrator card for an Administrator, an Event Administrator and an Operator; accessibility; browser tests updated

**Exit criteria**
- [x] Home is first in the navigation; Events has My Events, Calendar and Event Search, opening on the right one; old Calendar and Events I manage links still work; the profile has its four sections with one sign-in email; Administrators aren't offered the upgrade; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built (2026-12-19):** navigation from `mainNav()` and `phoneNav()` (`layout/nav.ts`): Home, Events, Groups, Reports, Profile (and Invite people for operators who don't run events); the phone bar Home, Events, Groups, Profile, or Home, Events, Profile for Event Organizers; "Events I manage" removed from Manage. The Events page (`EventsLayout`) has three section keys at their own paths: `/events/mine`, `/events/calendar`, `/events/search`. `/events` opens My Events when the member has an upcoming event of their own, otherwise Event Search, and sends an old search address (`/events?open=true`) to Search with its filters; `/calendar` and `/manage` redirect with their query strings; the ownership email links to `/events/mine`.
- **My Events:** `GET /api/v1/events?mine=true`: the visible list (TR-5.21) narrowed to events the member owns (or their group owns), coordinates, is linked to as Event Organizer, is assigned to, asked to work (not withdrawn) or is invited to; event summaries now carry `assigned`. The page shows upcoming events with what connects the member to each ("You run this", "Your group runs this", "You coordinate", "You’re its Event Organizer", "You’re assigned", "You asked to work this", the Invited tag), past events and archived events folded away, transfer offers and New event. The Calendar keeps its Month, List and Mine views.
- **Profile:** section keys Details, Gear, Location and search, Security and data (`/profile`, `/profile/gear`, `/profile/location`, `/profile/security`); Event Organizers have Details and Security and data. Details has the account, the form (without the sign-in email), the Event Administrator card and Sign out; the read-only email field and its "ask an Administrator" hint are gone (Administrators editing someone on Operators still change it there). Links to two-step sign-in, the email change and the home location point at their sections. The Event Administrator card and page tell Administrators who don't hold the role that they already have the rights, without the agreement or the upgrade button.
- **Docs:** guide sections Getting started, Profile, Events (tabs, My Events, Event Search, Calendar) and Event Administrators; Style Guide §8 and its phone reference images (regenerated); README needed no change.
- **Live (2026-12-19):** deployed (`cb6ce46`); the owner checked the navigation, the Events tabs, the profile sections and the Event Administrator card on hamcomms.org.
- **Checks:** `pnpm check` passes (644 API, 216 web, 23 shared tests); browser tests 61 passed in development (the accessibility check now covers the three Events tabs and the profile's Location and search and Security and data) and 57 against the production build.
- Decided with the owner (2026-12-19): the Manage section stays for its other pages (and may later hold Administrator pages); only "Events I manage" leaves it. Phone bar: Home, Events, Groups, Profile. Events opens on My Events, or on Event Search when the member has none. My Events includes events managed, assigned, requested and invited to. Settled by Claude, open to change: the profile section names (Details, Gear, Location and search, Security and data), the sign-in email under Security and data, Groups left off Event Organizers' phone bar, and Administrators shown a note instead of the upgrade.
- Found while reviewing the item: the second email entry is the Details form's read-only "Email (sign-in)" field, left over from before members could change their own sign-in email (FR-7.5), with an out-of-date hint; "Become an Event Administrator" showed for Administrators because the card only checks whether the role is held, not whether the rights apply (FR-1.20).

---

## Phase 26 — Menus, Status, Passwords and Clubs

**Goal:** the pages for running events and the system are one tap away in the profile menu, an event's status changes where it is shown, passwords can be checked while typing, and teams find how to become a verified club.

**Tasks — Manage and Administration**
- [x] Profile menu (top bar) entries **Manage** (Event Administrators and event managers who aren't Administrators, as today's Manage section) and **Administration** (Administrators), on every screen size (FR-22.11)
- [x] `/manage` and `/admin` pages listing their pages as keys, grouped by purpose (for Administration, for example People, Events and groups, Policies, System), with Help; built from `manageNav()`/`adminNav()` so the lists stay in one place. `/manage` was My Events' old address (Phase 25): it becomes the Manage page, and anyone without Manage pages is sent to My Events (FR-22.11, FR-19.5)
- [x] Side menu holds only the main items; the Profile page's phone-only Manage and Administration links go (FR-22.10, FR-22.11)

**Tasks — event status**
- [x] `PUT /api/v1/events/:id/status`: only the status, with the edit form's rules (event managers; only the Event Administrator cancels; un-cancelling as today), the same emails and audit entry as a status change through the form (FR-4.24, FR-4.1, FR-4.2)
- [x] The status in the event's header and on event cards (My Events, Event Search, Calendar list) becomes a status chooser for members who may change it: choose the new status and save in place; cancelling asks for confirmation; others see the plain tag. Event lists know who may change it from `myRoles` (owner or coordinator) (FR-4.24)

**Tasks — passwords**
- [x] A `PasswordField` in `components/ui` (DisplayField plus a **Show password** toggle button with `aria-pressed`, hidden again when the form is sent), with a test and a gallery specimen; used for every password field: sign-in, password reset, accepting an invitation, change password, change email, two-step sign-in, security keys, closing the account (FR-2.10)

**Tasks — clubs**
- [x] On a team's page, Group Managers see **Become a verified club** in its own panel at the top (or the pending application's state, with Withdraw); verified clubs keep "Change the name or callsign" where it is; the Groups page points Group Managers of teams to it (FR-17.22)

**Tasks — guide and tests**
- [x] User guide (navigation, Manage and Administration pages, changing status, show password, becoming a club), Help mappings for `/manage` and `/admin`, Style Guide (§6 PasswordField, §8 navigation)
- [x] Tests: the menu entries per role and screen size, the two pages and their keys, the side menu, `/manage` for someone without Manage pages; the status route (who may, cancelling, emails, audit) and the in-place chooser (shown only to those who may, confirmation for cancelling); PasswordField (toggle, hidden on submit, accessibility, password managers still see `type="password"` on submit); the club panel; browser tests updated

**Exit criteria**
- [x] Manage and Administration open from the profile menu on desktop and phone and list their pages; the side menu has only the main items; an Event Administrator changes an event's status from its header and from My Events; every password field can be shown; a team's Group Manager sees how to become a verified club at the top of its page; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built (2026-12-19):** the profile menu has **Manage** (members with Manage pages who aren't Administrators) and **Administration** (Administrators); `/manage` and `/admin` (`pages/NavSectionsPage.tsx`) show their pages as keys in panels: Manage has People (Invitations, Operators), Records (Archive, Audit log) and Help (User guide); Administration has People, Events and groups, Policies and System. `/manage` sends members without Manage pages to My Events, so Phase 25's redirect still works for them. The side menu is the main items only, and the Profile page's phone-only links are gone.
- **Status:** `PUT /api/v1/events/:id/status` (event managers; only the Event Administrator cancels or un-cancels; opening tells the groups as before; audited; assigned operators emailed on cancelling or un-cancelling). `EventStatusControl` is a disclosure button in the tag's style ("Planned (change the status of …)") opening the other statuses as keys; cancelling asks first. It is in the event's header (from the event's permissions, not while archived) and on event cards and the Calendar list (from `myRoles`, not while suspended, not on the archived list). The edit form's helper that sends the email is shared (`tellAssigned`).
- **Passwords:** `PasswordField` with a Show key (toggle button, `aria-pressed`, an LED), hidden again in a capture-phase submit listener so the input is `type="password"` before React's handler runs; used for all 12 password inputs on 7 pages.
- **Clubs:** the club application moved out of "Manage the group" into **Become a verified club**, a panel at the top of a team's page for its Group Managers (with the pending application and Withdraw); verified clubs keep "Change the name or callsign" under Manage the group. The Groups page tells Group Managers of teams where to find it.
- **Owner's follow-up (2026-12-19):** after the first deploy, every Manage and Administration page got a link back ("← Manage" or "← Administration", from `sectionHomeFor()` in the shell, on the exact address so detail pages keep their own back links), and Administrators got **Administration** in the desktop side menu, below the main items, and members with Manage pages **Manage** (FR-22.11 updated). The phone bar is unchanged.
- **Live (2026-12-19):** deployed (`be92022`, then `3f515ed` and `a978f17` with the links back and the side-menu Manage and Administration items); the owner checked it on hamcomms.org.
- **Checks:** `pnpm check` passes (645 API, 222 web, 23 shared tests); browser tests 61 passed in development (the accessibility check covers the Administration page; the journeys open Manage and Administration from the profile menu, change a new event's status from its header, and show a password on the sign-in page) and 57 against the production build.
- Decided with the owner (2026-12-19): all three of the last backlog items, plus the club item (applying already exists under "Manage the group", so the work is making it easy to find); **Manage** and **Administration** as two profile-menu entries, each opening its own page of keys; the side menu keeps only the main items, so these pages are reached from the profile menu on every screen size; status changed in place rather than through the edit form.
- Settled by Claude, open to change: the page addresses `/manage` and `/admin`; the Administration groups; the status chooser on event cards as well as the header; the confirmation only for cancelling; a separate status route (the edit route takes the whole form).

---

## Phase 27 — Section Keys for Home and Groups

**Goal:** Home and Groups switch their parts with the same section keys as the profile, the keys fit two-line labels, and clubs are applied for from a group.

**Tasks**
- [x] Softkeys fit two-line labels: the key grows instead of overflowing, keys in a row share the tallest height, LED and label aligned at the top (NFR-1.8, Style Guide §6.2)
- [x] Pages shown under section keys don't repeat a page title: `PageHeader` inside a section layout shows only its description
- [x] Home: keys **Home**, **My History**, **Invite People** (operators) at `/home`, `/home/history`, `/home/invite`; the Home panels under the first; the "After-action reports" link leaves Home (Reports stays in the side menu) (FR-22.12)
- [x] Groups: keys **My Groups**, **Find Groups**, **New Group** (Event Administrators) at `/groups/mine`, `/groups/find`, `/groups/new`; `/groups` opens My Groups, or Find Groups for a member in no group; the "Apply for a club" key and page go (`/groups/apply-club` opens New Group) (FR-17.23, FR-17.16)
- [x] Guide (Home, Groups, clubs), Help mappings, tests (the keys and addresses per role, the redirects, two-line keys, accessibility) and browser tests

**Exit criteria**
- [x] Home and Groups switch parts with section keys, content underneath; two-line keys look right on the profile; a club is applied for from a group's page; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built (2026-12-19):** softkeys are `min-h-14 h-full` with the LED line and label at the top (`justify-start`, `py-2`, `leading-tight`), so a wrapped label grows the key and every key in a row matches the tallest. `InsideSectionKeys` (`pages/section-keys.ts`) tells `PageHeader` it is inside a section layout, so the part shows only its description. `HomeLayout` (keys for operators; Event Organizers have none) with `/home`, `/home/history` and `/home/invite` (the Invitations page, lazy-loaded); the Home page's link row is gone. `GroupsLayout` with `GroupsStart`, `MyGroupsPage`, `FindGroupsPage` and `GroupCreatePage` (Event Administrators only); `ClubApplyPage` removed and `/groups/apply-club` redirects to `/groups/new`. The API's `POST /club-applications` (a new club in one step) is left in place, unused by the web app.
- **Live (2026-12-19):** deployed (`45367d3`, then `e4d9776` with the phone bar); the owner checked Home's and Groups' keys, the two-line profile keys and the phone bar on hamcomms.org.
- **Checks:** `pnpm check` passes (645 API, 225 web, 23 shared tests); browser tests 63 passed in development (new: two-line profile keys fit and line up at 360 px; the accessibility check covers Home's and Groups' new parts) and 59 against the production build.
- Decided with the owner (2026-12-19): Home's keys are Home, My History and Invite People, with Reports left in the side menu and taken off Home; Groups' keys are My Groups, Find Groups and New Group, with New Group hidden from members who can't create groups; "Apply for a club" goes: people create a group, then apply to make it a verified club.
- **Phone bar (owner's follow-up, 2026-12-19):** Home, Events, Groups and Reports for operators, Home and Events for Event Organizers; Profile is reached from the top bar's profile menu. This also gives phones a way to after-action reports now that Home doesn't link them (FR-22.10).

---

## Phase 28 — Top Bar on Small Phones

**Goal:** on the smallest phones the top bar stays on one row with the callsign menu at the right, and its menu is always fully on screen.

**Tasks**
- [x] Signed-in top bar under 640 px: one row, no wrapping; the wordmark can shrink, Help shows as its "?" icon (as About already does), names kept for screen readers (NFR-1.9)
- [x] Theme: the Dark / Light / Auto buttons hidden from the signed-in top bar under 640 px and shown as a "Theme" group of the same three keys inside the account menu, which keeps saving the choice to the profile (not during a role preview); 640 px and up unchanged; signed-out pages keep the buttons (NFR-1.9, Style Guide §2.5)
- [x] The account menu's panel stays within the screen: right-aligned to the screen edge on small screens, no wider than the screen less a margin, scrolling if taller (NFR-1.9, NFR-1.2)
- [x] Guide (the top bar and theme), Style Guide §2.5 and §8 (done with the requirement)
- [x] Tests: the theme keys in the account menu (choosing saves to the profile, pressed state, no request during a preview), the top bar's controls at 360 and 393 px on one row with the menu inside the viewport (browser tests at a Pixel 3's size), accessibility in both themes

**Exit criteria**
- [x] On a Pixel 3 (393 px) and at 360 px the top bar is one row, the callsign menu opens fully on screen and holds the theme choice; wider screens are unchanged; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built (2026-12-19):** the signed-in header is `flex-nowrap` under 640 px (`sm:flex-wrap` above), the wordmark a size smaller there and allowed to shrink, the controls `shrink-0`; Help shows only its "?" under 640 px (its name stays for screen readers, as About's does); the callsign is cut at 9 characters there (12 above). `ThemeSwitch` takes a class: `hidden sm:flex` in the top bar, and a full-width copy in the account menu's "Theme" item (`sm:hidden`), so exactly one shows at any width; both save to the profile as before. The menu's panel is limited to the screen's width less 2 rem and its height, scrolling if needed. Signed-out layouts are unchanged.
- **Live (2026-12-19):** deployed (`39a6180`); the owner checked it on their Pixel 3.
- **Checks:** `pnpm check` passes (645 API, 226 web, 23 shared tests); browser tests 69 passed in development (new: at 393 px, a Pixel 3's width, and at 360 px, signed in as an Administrator, the header is one row with the account button at the right, its menu fully on screen with the theme keys, and the accessibility check passes; at 1024 px the theme buttons stay in the top bar) and 65 against the production build.
- Decided with the owner (2026-12-19): the theme choice moves into the callsign menu, below 640 px. Found on the owner's Pixel 3: the top bar wrapped, the callsign button fell to the second row at the left, and its right-aligned menu opened off the left edge of the screen.
- Settled by Claude, open to change: Help as an icon on small screens like About; signed-out pages keep the theme buttons (they have no account menu and room for them).

---

## Phase 29 — Helpers, Self-Assignment, Organizer Callsigns and CSV Import

**Goal:** groups keep the helpers who staff stations without an account, and event managers assign them, and themselves, like members; Event Organizers can record a callsign; Administrators invite people in bulk from a CSV file.

**Tasks — self-assignment**
- [x] `assignableWhere()` also lets an event's managers (its Event Administrator, including an Administrator who owns it, and its Coordinators) be assigned by any of its managers, themselves included; the candidate list shows them; FR-11.4 warnings as for anyone (FR-11.2)

**Tasks — helpers who aren't on HamComms**
- [x] Schema: `helpers` (group, name, callsign unique among helpers and never a member's, mobile phone, notes, removed-at) and `helper_gear`; assignments name either a member or a helper (`user_id` or `helper_id`, never both, checked in the database); migration, sample data and seed (one helper in the Ridgeline club, placeholder details) (FR-11.8)
- [x] API: a group's helpers (list, add, edit, remove) for its Group Managers and Administrators, visible to its members (FR-11.8, FR-11.9); `can` rules and the permission-matrix test; audited
- [x] Staffing: helpers of the manager's groups in the candidate list; assign, move and remove under the same locks, capacity check and warnings; coverage and gear coverage count them; no emails to helpers (FR-11.10)
- [x] Schedule, print, PDF, CSV and Team page show helpers' name and callsign marked not on HamComms; phone, notes and gear only for the event's managers and the helper's group's members (FR-11.11, TR-5.11)
- [x] Attendance and history for helpers; removing a helper keeps past assignments as history under their name and deletes contact details and notes; retention covers them (FR-11.12, FR-11.13)
- [x] Callsign match: when an account gets a helper's callsign (accepting an invitation, an approved request to join, or a callsign change), the helper's Group Managers are emailed to confirm on the group page; confirming moves the last 60 days of the helper's assignments into the member's history and future assignments to the member, then removes the helper; declining keeps both. The member isn't told until it's confirmed (FR-14.7, NFR-2.9)
- [x] Web: a **Helpers** panel on the group page (Group Managers edit, members view), helpers in the staffing candidate list and on station, schedule and team views with a "Not on HamComms" tag, the match confirmation for Group Managers

**Tasks — Event Organizers' callsign**
- [x] Optional callsign on the Event Organizer's invitation profile step and profile; uniqueness, upper case, `recordCallsignChange()` and the email as for operators, no licence check (FR-7.19)

**Tasks — CSV import**
- [x] Administration › Import people: upload a CSV (name, email, optional callsign; UTF-8, a header row, up to 500 rows), a preview of who will be invited and who is skipped and why, an optional group to join on accepting, then send: Operator invitations recorded as imported by the Administrator (`approvalMethod`), audited; CSV parsing guarded against formulas and oversized files (FR-16.2, FR-3.13, TR-5)

**Tasks — guide and tests**
- [x] User guide (helpers, assigning yourself, Event Organizers' callsign, importing people), Help mappings, Deployment/Administrator notes as needed
- [x] Tests: self-assignment rules; helpers' permissions and visibility (who sees names, who sees phone and gear), assigning and coverage with helpers, history and removal, the callsign match (confirm, decline, nobody else told); the Event Organizer callsign; the CSV import (preview, skipped rows, invitations, group joining, bad files); accessibility; browser tests

**Exit criteria**
- [x] A Group Manager adds a helper with gear and assigns them to a station, where they fill a slot and their gear counts; the schedule shows them as not on HamComms; an event manager assigns themselves; an Event Organizer adds a callsign; an Administrator imports a CSV and invitations go out; a new member with a helper's callsign gets the helper's history once a Group Manager confirms; `pnpm check`, browser tests and production-build tests pass

**Notes**
- **Built (2026-12-19):**
  - **Self-assignment:** `assignableWhere()` also admits the event's owner, its owning group's managers and its Coordinators, so any manager can assign any of them, themselves included.
  - **Helpers:** migration `0021_helpers`: `helpers` (group, name, callsign unique among active helpers and checked against members, phone, notes, `removed_at`, `merged_into_user_id`), `helper_gear`, `helper_matches`; `assignments.user_id` is now nullable with `helper_id` beside it and a check that exactly one is set, so coverage, capacity (`stationShifts`), open positions and the station-full lock count helpers without other changes. `modules/helpers/` (routes under `/groups/:id/helpers`, `/helper-matches`; `can.manageHelpers`/`can.viewHelpers` in the permission matrix; audited as entity `helper`). Staffing: `helperCandidates()` and `helperWarnings()` (overlaps only), `POST /assignments` takes `userId` or `helperId`, move and remove work for both, no emails to helpers; `loadStaffing()` adds helpers with `helper: { id, notes, gear }`, phone/notes/gear only for the event's managers and the group's members (`seesHelperDetails`), which feeds the staffing screens, Team page, schedule, print, PDF and CSV ("(not on HamComms)" in the exports); helper gear counts in gear coverage. Removing keeps past assignments, deletes contact details, gear and future assignments. `noteHelperMatch()` runs when an invitation is accepted and on any callsign change (`recordCallsignChange`); confirming moves the helper's assignments in events ending in the last 60 days, and later ones, to the member (`mergeHelper`). Retention keeps history entries only for members. Seed: Jordan Helper (N0HELP) in the Ridgeline club; the seed clears sample helpers.
  - **Event Organizer callsign:** optional on the invitation's profile step and in the profile (`Callsign (optional)`); empty clears it for organizers, operators can't clear theirs; uniqueness as for operators.
  - **CSV import:** the browser reads the file with `importRowsFromCsv()` (shared parser, header-named columns, 500 rows, 1 MB); `POST /api/v1/invitations/import` (Administrators) previews each row (invite, member, invited, duplicate, invalid) and, with `send`, creates Operator invitations approved by the Administrator, with the group to join and the name and callsign stored on the invitation (new `invitations.full_name`/`callsign`) to prefill the acceptance form; a callsign a member holds isn't offered. Administration › Import people.
  - **Web:** helpers below the operators in the station panel, "Not on HamComms" tags and helper details on station, Team and schedule views; the group page's **Helpers not on HamComms** panel (add, change with gear rows, remove, history, match confirmation); guide sections for helpers, assigning yourself, the Event Organizer callsign and importing people.
- **Checks:** `pnpm check` passes (665 API, 231 web, 26 shared tests); browser tests 70 passed in development (new: the club's helpers on its page; the import page in the accessibility check) and 66 against the production build. The role-preview journey now accepts `/events` opening My Events (a timing-dependent check left over from Phase 25).
- Decided with the owner (2026-12-19): the two last backlog items (helpers who aren't on HamComms; Event Organizers without a callsign), plus the CSV import (FR-16.2) and self-assignment for event managers (a new request: managers couldn't assign themselves without asking to work their own event). Event Organizers already join by invitation without a callsign, so that item became an *optional* callsign under operators' rules. Helpers fill slots and count toward coverage; a callsign match moves history only after a Group Manager confirms; helpers' names are shown to everyone who sees the event's schedule, their phone, notes and gear only to managers and the group; a helper's record holds name, callsign, mobile phone and notes; any of an event's managers can be assigned by any of its managers; the CSV import is for Administrators, with an optional group to join.
- Settled by Claude, open to change: removing a helper keeps their history but deletes their contact details; helpers receive no email; the import limit of 500 rows a file; summary reports (FR-14.5) left in the backlog.

## Phase 30 — Maps

**Goal:** every place picker shows the place on a map and lets it be chosen or moved there, with the address offered for a chosen point; an event's stations are shown on a map. Tiles are self-hosted (a Cloudflare R2 bucket on hamcomms.org's own domain), so browsers still load nothing from third parties.

**Branch:** `maps`, from `next` (then the same as `main`). It is merged into `main` by a pull request once it runs well on the owner's development machine (PR #10).

**Owner tasks (Cloudflare)**
- [x] Create a private R2 bucket for map data (`hamcomms-tiles`) with a read-only token for the app (Deployment.md §3.2a); no custom domain or CORS rule (the app passes it through)
- [x] Upload the world PMTiles file (a Protomaps daily build, about 140 GB, kept at full size) and the basemap fonts and sprites with the map-copy Worker (`pnpm maps:worker login`/`deploy`/`secret put COPY_SECRET`, `pnpm maps:copy <worker-url>`, then `pnpm maps:worker delete`); Deployment.md §3.2a
- [x] Set `MAP_TILES_S3_ENDPOINT`, `MAP_TILES_S3_BUCKET`, `MAP_TILES_S3_ACCESS_KEY_ID` and `MAP_TILES_S3_SECRET_ACCESS_KEY` on Render once the branch is merged (endpoint and bucket by Claude, the keys by the owner, 2026-12-21)

**Tasks — map data and serving**
- [x] Configuration: `MAP_TILES_URL` (the bucket's address) or `MAP_TILES_FILE` (a file on the app's disk, served by the app with range requests, for development and self-hosting); neither means maps are off; the page CSP adds only that origin to `connect-src`; `GET /api/v1/settings/public` (or the existing config endpoint) tells the web app whether maps are on and where the tiles are (TR-13.13)
- [x] Development: a script (`pnpm maps:dev-tiles`) that downloads a regional extract around the seed data (Colorado) with the `pmtiles` CLI in Docker, and the fonts and sprites, into a git-ignored folder; `.env.example`, README and launch configurations (TR-13.14)
- [x] Licences: MapLibre GL JS and `pmtiles` (BSD-3-Clause) pass `pnpm check:licenses`; the map fonts' OFL and OpenStreetMap's ODbL attribution in the third-party notices (TR-1.7)

**Tasks — reverse lookup**
- [x] `lookupPlace()`'s companion `reversePlace(lat, lon)`: Nominatim `/reverse` through the same one-a-second slot, cache (keyed by the point rounded to about 10 m) and User-Agent; returns the same `PlaceMatch` (address text, country, region, county, city, time zone); `GET /api/v1/places/reverse` for signed-in members, rate-limited like the lookup; fake geocoder in tests (TR-13.6, FR-4.25)

**Tasks — the map components**
- [x] `MapView` (shared UI, loaded on demand): MapLibre with the PMTiles protocol, the Protomaps style in light or dark following the theme, coloured from the `--ro-*` tokens read at run time; OpenStreetMap attribution; keyboard pan and zoom; markers with labels; a text fallback when maps are off or WebGL is missing (TR-13.12, NFR-1.10)
- [x] `MapPointPicker`: shows the current point; click, tap or drag the marker to move it; a centre mark with **Use the map's centre** for keyboard and screen-reader users; **Find the address** runs the reverse lookup and offers **Use this address**; latitude and longitude fields stay and stay in step (FR-4.25, NFR-1.10)
- [x] `PlacePicker` gains the map: after a text match is chosen it shows on the map to confirm, and the point can be adjusted; or the place can be chosen on the map first
- [x] Component tests with a stand-in map, axe checks, gallery specimens; Style Guide section for maps (colours, markers, the centre mark)

**Tasks — where maps appear**
- [x] Event form: the location's point picked or confirmed on the map; using the address from a point fills the location text, region parts and suggested time zone as a text lookup does (FR-4.25, FR-4.14)
- [x] Station form: the point picked on a map centred on the event's location (or the other stations, shown faintly); **Use this address** fills the location text; not for mobile stations (FR-5.12)
- [x] Home location (profile and accepting an invitation): chosen or confirmed on a map; the stored point is still rounded (about 1 km), and the map says so (FR-7.11, NFR-2.11)
- [x] Event Search: the starting point chosen by name or on the map (FR-19.1)
- [x] Stations page: a map of the event's stations with their numbers and Net Control picked out, linked to the list; mobile stations listed as having no fixed place; the station's details show its own map, address and map link (FR-5.8)

**Tasks — guide and tests**
- [x] User guide (choosing places on the map, the stations map), Help mappings; Deployment.md (the bucket, CORS, uploading and refreshing the tiles, self-hosting with a local file); Hosting.md (R2 storage for map data); Administrator notes
- [x] Tests: configuration and CSP (maps on and off), the local-file tile route (ranges, only the configured file), the reverse lookup (cache, limit, validation of Nominatim's answer, signed-in only), map pickers filling the forms, home points rounded, the stations map showing only visible stations; accessibility; browser tests with a small extract (desktop and phone), and production-build tests for the CSP

**Exit criteria**
- [ ] On the owner's machine: an Event Administrator picks an event's place and its stations' points on the map, fills a station's address from its point, sees the stations map with Net Control; a member sets a home location on the map; Event Search starts from a point on the map; everything still works with maps off; `pnpm check`, browser tests and production-build tests pass; the pull request into `main` is ready

**Notes**
- **Built (2026-12-20):**
  - **Map data:** `MAP_TILES_URL` (bucket) or `MAP_TILES_FILE` (local file, served by the app at `/api/map-data/` through `@fastify/static` with ranges, only the file, `fonts/` and `sprites/`; a missing file logs a warning and leaves maps off); `mapSource()`/`mapConnectOrigin()` in `apps/api/src/maps/map-data.ts`; `/api/v1/branding` carries `map` (null when off); the page CSP's `connect-src` gains only the bucket's origin. `pnpm maps:dev-tiles` (`tools/fetch-map-data.sh`) extracts Colorado (513 MB) from the latest Protomaps build with `protomaps/go-pmtiles` in Docker and fetches the fonts and sprites from protomaps/basemaps-assets into `data/maps/` (git-ignored); `.env.example` sets `MAP_TILES_FILE`. MapLibre GL JS 6, `pmtiles` 4 and `@protomaps/basemaps` 5 (all BSD-3-Clause) are in the web app; MapLibre's worker is a Vite asset served from our origin (`setWorkerUrl`), so the CSP needed no new script or worker allowance.
  - **Reverse lookup:** `Geocoder.reverse()` (Nominatim `/reverse`, validated like `/search`; "Unable to geocode" is null), `reversePlace()` through the same one-a-second slot and the same cache table (keys ` reverse <lat>,<lon>` at 4 decimals, about 10 m), keeping the chosen point; `POST /api/v1/places/reverse` (signed in) and `/places/reverse-for-invitation` (with a valid invitation link), 20 and 10 a minute.
  - **Components:** `MapPointPicker` (click or tap, drag the pin, **Use the map's centre** with a centre mark, the point in a status line, **Find the address** → **Use this address** with the OpenStreetMap attribution; reference markers such as the other stations) and `PointsMap` in `components/ui/maps.tsx`; the engine (`map-engine.ts`: style from the Protomaps flavour with the ground from `--ro-bg`, light/dark following the theme, no rotation, markers hidden from screen readers) is loaded on demand. Style Guide §6.12; gallery specimens.
  - **Where:** the event form's Place (the point on the map, **Use this address** fills the place, region parts and time zone), the station form (starts at the event's place, other stations faint; the address fills Location), the profile's and the invitation's home location and Event Search's place (`PlacePicker` with `map`: a chosen match is confirmed on the map and can be moved, or the place chosen on the map; a moved point is named by the address there, or by its coordinates), and the Stations page (the stations with points, numbered, Net Control ringed, with a count and mobile stations noted). Sample data: four more Ridgeline stations have points.
- **Also on this branch (owner requests, 2026-12-20):** the development role switcher reloads its list when opened and retries by email after a re-seed (it kept stale ids, so signing in failed with 404); on the Coverage page every station that opens the staffing panel (waterfall bars, open-station chips, the phone list, table rows) lights up under the pointer, and a line says to choose a station to assign people, yourself included, since event managers couldn't find where to assign themselves. A station's name beside its waterfall bar opens it too, and clicking an hour of the scope moves the time cursor there (Style Guide §7.1, the guide's Coverage section). The station panel has **Assign myself** for event managers (FR-11.14, Requirements 2.19), using the candidate list the server already sends (managers are always assignable): it assigns their suggested hours with the usual warning confirmation, and is disabled with the clash's station and hours when they're assigned elsewhere at the same time. The server refuses a manager's own assignment or move into an overlapping time with 409 `SELF_CLASH`, even with `confirmWarnings` (`refuseSelfClash` in `staffing.routes.ts`); others can still be assigned over a confirmed warning.
- **Map-copy Worker (owner request, 2026-12-20):** uploading the world file from the owner's connection ran at 1–3 MB/s with 256 MB parts timing out, so `tools/map-copy-worker/` copies it inside Cloudflare instead: `worker.js` (an R2 binding to `hamcomms-tiles`; `/start`, `/part` fetching a byte range from `build.protomaps.com` and streaming it into `uploadPart` through a `FixedLengthStream`, `/complete`, `/abort`, `/put` for small files, `/head`; a bearer `COPY_SECRET` compared in constant time; only Protomaps and `basemaps-assets` as sources, only `.pmtiles`, `fonts/` and `sprites/` as keys), `wrangler.toml`, and `copy.mjs` (`pnpm maps:copy`), which keeps the upload id and each part's ETag in `data/maps/copy-state.json`, copies six parts at a time with retries, joins them and checks the size, then copies the 1,065 font and sprite files, resolving the repository's 252 symbolic links to their files. `pnpm maps:worker` runs `wrangler@4` with `pnpm dlx` (not a dependency). Tried with `wrangler dev` (workerd with a local R2): the secret, key and source checks; a two-part copy from the real build joined to an object identical to the source; all fonts and sprites (a symlinked font arrived as the real file); a copy killed after its first part carried on from part 2. Not yet run on Cloudflare itself (the free plan's CPU limit is the open question).
- **Request to Work from the overview (owner request, 2026-12-20; FR-10.9, Requirements 2.20):** an event's Overview shows operators a **Request to Work** key when the event takes their request, which opens the same request form in place (Cancel closes it); once sent, the Overview shows the request with Change request and Withdraw, like the event's request page, which is renamed from My request to **Request to Work**. Both are `RequestToWork` (`EventRequestPage.tsx`; `onOverview` starts collapsed and shows nothing while loading or when requests can't be made). The invitation notice and the guide's Requests to work section say Request to Work.
- **Checks:** `pnpm check` passes (672 API, 238 web, 26 shared tests); browser tests 72 passed in development and 68 against the production build (the map journeys run where map data is configured, and the production run confirms the page CSP allows the maps).
- Decided with the owner (2026-12-20): self-hosted tiles in a Cloudflare bucket (keeps NFR-2.10); every place picker can choose or confirm the place on a map; the work happens on a branch merged by pull request once it runs well locally.
- Settled by Claude, open to change: MapLibre GL JS with Protomaps PMTiles (vector tiles in one file, no tile server); the address from a point only when asked (Nominatim's policy); maps off without configuration, so self-hosters and tests need nothing; no printed map on the schedule (it can follow later); no separate map on each station's card (many maps on one page strain phones' WebGL limits), so FR-5.8 keeps the card's location text and map link; the world file kept at full size (owner).

## Phase 31 — Map Data Limits, Overstaffing and R2 Cost

**Goal:** (1) the map data hamcomms.org passes through from its bucket serves maps on its own pages and can't be downloaded in bulk through it (TR-13.16). Browsers on other sites are already refused (`Cross-Origin-Resource-Policy: same-origin`, no CORS headers, checked on hamcomms.org), but any script could ask `/api/map-data/` directly: there is no limit on requests, and an open range (`bytes=0-`) or a request without a range returns the whole 140 GB file in one answer, all of it counted against Render's outgoing bandwidth. (2) Event managers can overstaff a station by assigning past its slots, after confirming (FR-11.15). (3) With the 140 GB map file, R2 storage is always past the free 10 GB, so the Usage page estimates the month's R2 cost (FR-16.8).

**Branch:** `map-data-limits`, from `main`; merged by pull request.

**Tasks — map data limits**
- [x] The tile file answers only a single closed range of at most 4 MiB: a request without a range, an open-ended range or a longer one gets 416 (TR-13.16 a), in both the bucket pass-through and the local file (`MAP_TILES_FILE`). Check against the world file that no tile or directory is larger (the largest the maps ask for while browsing dense cities at full zoom), and raise the cap if one is
- [x] At most 1,200 map data requests a minute per network address, then 429 (TR-13.16 b), with `@fastify/rate-limit` on the map data routes only (keyed by the client address, which `TRUST_PROXY_HOPS` makes the visitor's)
- [x] At most 1 GB of map data an hour per network address, counted from each answer's length, then 429 until the hour's window moves on (TR-13.16 c); in memory per process, old entries dropped
- [x] Fonts and sprites keep answering whole files (small), within (b) and (c)
- [x] API tests: a range over the cap, an open range, no range and multiple ranges are refused; the request and byte limits answer 429 and reset; ordinary map requests are unaffected; the same rules for the local file
- [x] Deployment.md §3.2a (cost paragraph), CLAUDE.md (Maps convention, decision log)

**Tasks — overstaffing (FR-11.15)**
- [x] API: assigning or moving into hours when the station is full gives a new assignment warning (kind `full`: "Ridge Top is full 07:00–09:00 (2 of 2 on duty)") instead of 409 `STATION_FULL`, so the assignment goes ahead only with `confirmWarnings`, like the other FR-11.4 warnings; for members and helpers, by any event manager, and for **Assign myself** (the `SELF_CLASH` rule is unchanged)
- [x] Changing a shift's hours into a full time warns the same way
- [x] Station edits: `SLOTS_BELOW_ASSIGNED` only when the slots are *lowered* below the most people on duty at once; saving an already overstaffed station with its slots unchanged (or its name, hours, notes…) works. Station hour changes that cut shifts keep their current rules
- [x] Coverage arithmetic (`stationSegments`, `stationGaps`, `stationLevel`, the waterfall's brightness, `staffingLevel`) treats more people than slots as fully staffed, never more than full or negative; "operators still needed" and public summaries' open positions stay 0 for such times
- [x] Web: the full-station warning appears in the existing confirmation (`withWarnings()`) for Assign, Assign myself, Move and shift changes; the candidate list doesn't hide or disable anyone because the station is full; an overstaffed station looks like a fully staffed one (FR-11.15 "same as fully staffed"), with everyone on duty listed
- [x] Schedule, print, PDF and CSV list everyone assigned (no change expected; checked by a test)
- [x] Guide: "Staffing a station" (overstaffing with the confirmation), the troubleshooting row "An assignment is refused because the station is full" (now a warning; slots can't be lowered below those on duty)
- [x] Tests: API (warning without confirmation, assigned with it, by a Coordinator, a helper, a move, Assign myself; lowering slots refused, other edits of an overstaffed station saved; coverage counts) and web (the confirmation, an overstaffed station shown as full)


**Tasks — R2 cost on the Usage page (FR-16.8, TR-13.17)**
- [x] Config: `R2_STORAGE_PRICE_PER_GB` (0.0185), `R2_FREE_STORAGE_GB` (10), `R2_CLASS_A_PRICE_PER_MILLION` (4.50), `R2_FREE_CLASS_A_MILLIONS` (1), `R2_CLASS_B_PRICE_PER_MILLION` (0.36), `R2_FREE_CLASS_B_MILLIONS` (10); non-negative numbers, checked at start-up; `.env.example`, `render.yaml` (the same values), Deployment.md's settings table. Already set to the defaults in the owner's `.env` and on Render (2026-12-21, by Claude, without a deploy)
- [x] `measureUsage()` adds a cost estimate: storage = max(0, GB − free) × price, Class A and Class B = max(0, millions − free) × price, and the total, in US dollars to the cent; with its source: Cloudflare's figures, or (storage only) the app's own measure (uploads + backups + the map file's size from one HEAD request to the map bucket, cached an hour); operations "not measured" without Cloudflare
- [x] Usage page: a "Cloudflare R2 cost this month (estimate)" panel with the storage, Class A, Class B lines and the total, each showing its amount, the free allowance and the price used, saying where the figures come from and that the bill is Cloudflare's
- [x] Guide: the Usage section; Deployment.md: the settings, and the cost paragraph in §3.2a pointing to the page
- [x] Tests: the arithmetic (below the free allowance is $0, rounding), defaults and settings, the Cloudflare and fallback sources (a fake R2 client and S3Mock for the HEAD), the page (axe)

**Exit criteria**
- [x] `pnpm check` passes; the map browser tests pass against the local file and the bucket pass-through, in development and the production build
- [ ] An event manager overstaffs a station on the Coverage page after confirming, and it shows as fully staffed
- [ ] On hamcomms.org, Administration › Usage shows the R2 cost estimate from Cloudflare's figures (about $2.25 a month in storage for the 131 GB map file plus uploads and backups)
- [ ] On hamcomms.org after deploying: maps still load and pan normally, and `curl -H "Range: bytes=0-" https://hamcomms.org/api/map-data/planet.pmtiles` is refused

**Notes**
- **Built (2026-12-21):**
  - **Map data limits:** `withLimits()` in `maps/map-data.ts` registers the map data routes (bucket pass-through or `@fastify/static` for the local file) in their own scope with an `onRequest` hook (429 `MAP_DATA_LIMIT` with `Retry-After`; for the tile file, 416 `BAD_RANGE` unless one closed range of 1 byte to 4 MiB) and an `onResponse` hook adding each answer's `content-length` to the address's hour. `MapDataMeter` keeps fixed one-minute and one-hour windows per `request.ip` (`TRUST_PROXY_HOPS` makes it the visitor's), in memory, forgetting idle addresses each minute. `MAP_DATA_LIMITS` are constants; `buildApp` takes `mapDataLimits` so tests use small ones. **The cap was checked against the world file:** reading all 2,917 leaf directories (355 MB) from R2, the largest of 179 million tiles is 475 KB (0.46 MiB) and the largest directory 161 KB, so 4 MiB is about eight times anything a map asks for.
  - **Overstaffing:** `fullPeriods()` (shared) finds the times a new shift would find the station full and how many are on duty; `fullWarning()` in `staffing.routes.ts` turns them into "Lookout is full Sat 14 Jun 11:00–12:00 (1 of 1 on duty); this overstaffs it.", added to the FR-11.4 warnings for assigning, moving and changing a shift's hours, so it needs `confirmWarnings` (the station lock, TR-4.6, still means two managers at once can't overstaff by accident). `STATION_FULL` and `shiftFits` are gone. Station edits refuse `SLOTS_BELOW_ASSIGNED` only when the slots are lowered. The coverage functions already cap the number on duty at the slots, so an overstaffed station reads as staffed and never short. The staffing panel now shows **Assign an operator** (and Assign myself) on a full station too, with a line saying it overstaffs it.
  - **Fixed on the way:** station edits read shifts with an inner join to `users`, which left out helpers: their shifts didn't follow a station's new hours and weren't counted when the slots were lowered. Now a left join (a test covers it).
  - **R2 cost:** `estimateR2Cost()` (shared) gives the storage, Class A and Class B lines and a total, to the cent; `measureUsage()` uses Cloudflare's month when available, otherwise uploads + backups + the map file's size (`mapFileSize()`, one HEAD through `S3Objects.size()`, cached an hour, a failure leaving it out). Prices come from `r2PricesFrom(config)`. The Usage page's **Cloudflare R2 cost this month (estimate)** panel is a table with the amount used, free allowance, price and cost per line and the total.
  - **Browser tests** now switch any map bucket off (`NO_MAP_BUCKET` in `playwright.config.ts`), so they use the local extract even when `.env` points at the real bucket (TR-13.14).
- **Checks:** `pnpm check` passes (686 API, 246 web, 28 shared tests); browser tests 72 passed in development and 68 against the production build, both map journeys included; the map journeys also passed through the bucket pass-through (the Colorado file in S3Mock, the limits in front), where an open range and no range were refused (416) and the map's 16 KB opening read answered (206).
- **For the owner:** with the 131 GB map file, the Usage page's **R2 storage** figure is far past the default storage limit (`limitStorageGb`, 10 GB), so Administrators would be emailed a warning every month: raise **File storage limit** in Administration › Settings (e.g. to 200 GB) after deploying.
- Decided with the owner (2026-12-21): close bulk downloading through the app with a per-address limit; Claude found while planning that one open-ended range returns the whole file, so the per-answer cap (a) comes with it. Numbers settled by Claude, open to change: 4 MiB per answer, 1,200 requests a minute and 1 GB an hour per address (well above a member panning around a map, which is typically tens of requests and a few MB a view; a club sharing one address at a meeting stays within them). They are constants, not settings.
- Decided with the owner (2026-12-21), overstaffing: any event manager (Event Administrators and Coordinators) may overstaff; it's a confirmation when assigning, not a station setting ("by assignment only"); no limit; an overstaffed station looks the same as a fully staffed one. Settled by Claude, open to change: Move, shift changes and Assign myself use the same confirmation; lowering a station's slots below those on duty stays refused; an overstaffed station never counts as needing operators.
- Decided with the owner (2026-12-21), R2 cost: subtract the free allowances, themselves settings; storage and operations, prices as env settings; without Cloudflare's figures, storage from the app's own measure. Settled by Claude, open to change: operations only from Cloudflare (the app can't count them); GB = 1,024³ bytes as on the rest of the page; Cloudflare's figure is the month's largest stored size, so the estimate can be slightly high in a month when storage grew; amounts in US dollars.
- Not covered: many addresses together (a distributed scraper) could still download through the app, more slowly; if that ever shows up in the Usage page or Render's bandwidth, move map data to `MAP_TILES_URL` on a domain under Cloudflare, or require a session.

---

## Backlog

Could-have items and anything moved out of a phase. Pull items into a phase when there is time.

- [ ] Saved searches with email alerts (C) (FR-19.4)
- [ ] iCalendar export and feed (C) (FR-9.4, TR-8.4)
- [ ] Earlier years' reports for a station of a recurring event (C) (FR-13.8); Phase 16 links copies to their originals
- [ ] Summary reports: events per operator, volunteers per event (C) (FR-14.5)
- [ ] Licence checks for other countries (C) (FR-18.12)
- [ ] A printed map of the stations on the schedule (after Phase 30)
- [ ] Translation of the interface (Assumption 7)
- [ ] Additional icons: GPS/APRS tracker, lantern, general app icons, event types (Style Guide §5.3)
- [ ] VFO knob reused for stepping through calendar months
