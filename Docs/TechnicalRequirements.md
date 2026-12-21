# HamComms — Technical Requirements

**Version:** 2.6 (Draft)
**Date:** 2026-12-16
**Related:** [Requirements.md](Requirements.md) (functional and non-functional requirements), [Hosting.md](Hosting.md) (hosting options and costs)

### Revision History

| Version | Date | Changes |
|---|---|---|
| 0.1 | 2026-12-01 | Initial draft. Version 1 of the application (RaceOrg) was built to it, with the decisions recorded in CLAUDE.md. |
| 2.0 | 2026-12-16 | Renamed HamComms; races become events. Removal of expired events and audit entries (TR-4.15, TR-4.16). New Section 14, outside services: the licence check (callook.info live, with the FCC's weekly file as a backup), geocoding with Nominatim, and distance search with PostgreSQL's `cube` and `earthdistance` extensions. Authorization extended to Event Administrators, groups and event visibility; public endpoints; required two-step sign-in. |
| 2.1 | 2026-12-17 | TR-5.21: one server-side visibility rule for events (Public, Group, Invite only) used by every list, search, count and page. TR-13.6: the one-request-a-second limit is kept by a slot reserved in the database rather than a job-queue worker. TR-13.8: county or district, and city or town. |
| 2.2 | 2026-12-18 | TR-4.14: version 1's data isn't moved; no migration script. |
| 2.3 | 2026-12-18 | TR-13.3 withdrawn and TR-13.4, TR-11.7 updated: no local FCC licence copy. |
| 2.4 | 2026-12-18 | TR-13.9–TR-13.11: usage figures (Section 14.3). |
| 2.5 | 2026-12-20 | Maps: TR-2.14 places may be chosen or confirmed on a map; TR-13.6 adds reverse lookups; TR-13.12–TR-13.15 self-hosted vector map tiles (Section 14.4), passed through by the app from a private bucket so they load from the deployment's own domain. |
| 2.6 | 2026-12-21 | TR-13.16: limits on map data passed through by the app (each answer's size, requests and bytes per network address), so it can't be downloaded in bulk through the deployment. TR-13.17: the R2 cost estimate's prices as configuration. |

---

## 1. Introduction

### 1.1 Purpose
This document defines the technology stack, architecture and engineering standards for building HamComms. It complements [Requirements.md](Requirements.md), which defines *what* the system does. This document defines *how* it is built.

### 1.2 Conventions
- **Shall** means mandatory; **should** means recommended.
- Each requirement has an ID of the form `TR-x.y`.
- Where a technical requirement exists to satisfy a functional or non-functional requirement, the related ID is given in the **Traces to** column.
- Specific library names are the chosen implementation. Replacing one with an equivalent library requires updating this document.

### 1.3 Architecture Summary

```
  Browser (React SPA)
        │  HTTPS, JSON, session cookie
        ▼
  ┌───────────────┐
  │ Reverse proxy │  Caddy or the hosting platform: TLS, compression
  └───────┬───────┘
          ▼
  ┌───────────────┐      ┌──────────────┐
  │  API server   │─────▶│  PostgreSQL  │
  │ Node/Fastify  │      └──────────────┘
  │ + built SPA   │
  └─┬───┬───┬───┬─┘
    │   │   │   └──────▶ File storage (local disk or S3-compatible)
    │   │   └──────────▶ SMTP email provider
    │   └──────────────▶ Licence data: callook.info (Section 14)
    └──────────────────▶ Geocoding: Nominatim (Section 14)
```

Browsers talk only to the API server; every outside service is called from the server (NFR-2.10).

HamComms is a **modular monolith**: one backend application, one database, and one single-page frontend, deployed together. There are no microservices.

---

## 2. Overall Architecture

| ID | Requirement | Traces to |
|---|---|---|
| TR-1.1 | The system shall consist of a React single-page application (SPA), a single backend API server, and a PostgreSQL database. | NFR-1.1, NFR-3.4 |
| TR-1.2 | The frontend and backend shall be written in TypeScript with `strict` mode enabled. | |
| TR-1.3 | The code shall live in one repository organized as a pnpm workspace with three packages: `apps/web` (frontend), `apps/api` (backend), and `packages/shared` (validation schemas, types and constants used by both). | |
| TR-1.4 | The backend shall be organized into feature modules (e.g. `auth`, `invitations`, `invitation-requests`, `users`, `groups`, `events`, `stations`, `search`, `public`, `requests`, `staffing`, `reports`, `archive`, `audit`). Each module shall own its routes, service logic and database queries. | |
| TR-1.5 | The frontend and backend shall communicate only through a versioned JSON HTTP API under `/api/v1`. | |
| TR-1.6 | In production, the frontend and API shall be served from the same origin (domain), so that session cookies do not need cross-site settings. | NFR-2.4 |
| TR-1.7 | HamComms is licensed under AGPL-3.0-or-later. All dependencies shall use licenses compatible with it (e.g. MIT, BSD, Apache 2.0, ISC, MPL 2.0, PostgreSQL License), enforced by an automated license check in CI. | NFR-3.4 |

---

## 3. Frontend

| ID | Requirement | Traces to |
|---|---|---|
| TR-2.1 | The frontend shall be built with React 19 (or later) and bundled with Vite. | |
| TR-2.2 | Styling shall use Tailwind CSS v4 (or later). Custom CSS shall be limited to the print stylesheet and cases Tailwind cannot express. | |
| TR-2.3 | Client-side routing shall use React Router. | |
| TR-2.4 | Server data fetching and caching shall use TanStack Query. Global client state libraries (e.g. Redux) shall not be used unless a clear need arises. | |
| TR-2.5 | Forms shall use React Hook Form with Zod schemas from `packages/shared`, so the same validation rules run in the browser and on the server. | FR-5.4 |
| TR-2.6 | Interactive components (dialogs, menus, tabs, comboboxes, date pickers) shall use an accessible, unstyled component library (Radix UI or React Aria) styled with Tailwind, rather than custom-built widgets. | NFR-1.3 |
| TR-2.7 | The layout shall be mobile-first and responsive, using Tailwind breakpoints, and fully usable at 360 px width. | NFR-1.2 |
| TR-2.8 | The event calendar shall use an accessible calendar component (version 1's own month grid, an HTML table), with a list view as an accessible alternative to the month grid. | FR-9.1, NFR-1.3 |
| TR-2.9 | Rich-text editing for event documentation and guidelines shall use TipTap (or equivalent) and output a restricted HTML subset. | FR-4.7, FR-4.8 |
| TR-2.10 | The UI shall support light and dark color schemes, with both meeting WCAG 2.2 AA contrast. | NFR-1.3 |
| TR-2.11 | Dates and times shall be formatted with the event's IANA time zone using the browser `Intl` API (or date-fns-tz). | NFR-1.5 |
| TR-2.12 | The production bundle should use route-based code splitting, keeping the initial JavaScript load under 250 KB gzipped. | NFR-3.1 |
| TR-2.13 | The user interface shall follow [UIStyleGuide.md](UIStyleGuide.md): its color tokens (dark and light), typography, icon set and component specifications. | NFR-1.2, NFR-1.3 |
| TR-2.14 | Places (an event's location, a station's location, a member's home location, a search's starting point) shall be entered as text and looked up when asked, then confirmed by the user from the matches, or chosen on a map (TR-13.12). There shall be no lookup while typing or while a map point is being dragged: a reverse lookup runs only when the member asks for the address of a chosen point (TR-13.6). | FR-4.14, FR-4.25, FR-7.11, FR-19.1, NFR-2.10 |
| TR-2.15 | Public pages (landing page, public summaries, invitation request, policies) shall be part of the same SPA, reachable without signing in, and load no more JavaScript than they need (their own route chunks). | FR-20.1, NFR-3.1 |

---

## 4. Backend

| ID | Requirement | Traces to |
|---|---|---|
| TR-3.1 | The backend shall run on the current Node.js Long-Term Support (LTS) release (24.x or later). | |
| TR-3.2 | The HTTP server shall use Fastify. | |
| TR-3.3 | Every request body, query string and route parameter shall be validated with Zod schemas from `packages/shared` before reaching business logic. Invalid input shall return HTTP 400 with field-level error messages. | NFR-2.4 |
| TR-3.4 | The API shall publish an OpenAPI 3 description generated from the route schemas. | |
| TR-3.5 | Errors shall be returned in one consistent JSON format: `{ "error": { "code", "message", "fields"? } }`. Stack traces shall never be returned in production. | NFR-2.4 |
| TR-3.6 | List endpoints shall support pagination, sorting and filtering. | FR-13.6, FR-15.4 |
| TR-3.7 | Background work (sending email, generating exports, licence checks, geocoding, the weekly licence import) shall run outside the request cycle using a PostgreSQL-backed job queue (pg-boss). No separate queue server (e.g. Redis) shall be required. | FR-11.6, NFR-3.4 |
| TR-3.8 | The backend shall provide a command-line tool to run database migrations and to create the first Administrator on a new installation. | NFR-3.6 |
| TR-3.10 | Public endpoints (those with `access: 'public'`) shall have their own response schemas, containing only the fields their page may show, so the serializer drops everything else. Public event summaries shall be built by one function, from which FR-20.3's forbidden fields are absent by construction, and a test shall check that none of them appears in a response. | FR-20.3, NFR-2.9 |
| TR-3.9 | The backend shall expose `/api/health` reporting application and database status, for uptime monitoring. | |

---

## 5. Database

| ID | Requirement | Traces to |
|---|---|---|
| TR-4.1 | The database shall be PostgreSQL 17 or later (development uses 18). PostgreSQL is released under the PostgreSQL License, an open-source license with no fees for any use, including commercial use. | NFR-3.4 |
| TR-4.2 | Database access shall use the Drizzle ORM with SQL migrations kept under version control. Schema changes shall be made only through migrations. | |
| TR-4.3 | All date-time values shall be stored as `timestamptz` (UTC). Each event shall store its IANA time zone name (e.g. `America/Los_Angeles`). | NFR-1.5 |
| TR-4.4 | Primary keys shall be UUIDs (v7, for index-friendly ordering). | |
| TR-4.5 | Data integrity rules shall be enforced in the database as well as the application, including: unique callsigns (case-insensitive), unique station numbers per event, one owner per event (an Event Administrator or a group, never both), station closing time after opening time, and foreign keys on all relationships. | FR-5.4, FR-5.7, FR-7.2 |
| TR-4.6 | Assigning operators to slots shall run in a transaction that locks the station, so that two event managers cannot overfill the same station at the same time. | FR-11.2, FR-11.3 |
| TR-4.7 | Archivable tables (events, users, after-action reports) shall have a nullable `archived_at` column. Default queries shall exclude archived rows. Archiving shall never delete rows. | FR-15.1–FR-15.6 |
| TR-4.8 | The archive view and report search shall use PostgreSQL full-text search. No external search service shall be required. | FR-13.6, FR-15.4 |
| TR-4.9 | Overlapping-assignment warnings should use PostgreSQL range types (`tstzrange`) and overlap queries. | FR-11.4 |
| TR-4.10 | The audit log shall be an append-only table recording actor, action, entity type, entity ID, timestamp, and a JSON summary of changes. The application database user shall not have permission to update or delete audit rows. | FR-16.3 |
| TR-4.11 | The application shall connect with a database user that has only the permissions it needs. It shall not connect as a superuser. | NFR-2.3 |
| TR-4.12 | Distance search shall use PostgreSQL's `cube` and `earthdistance` extensions (both part of PostgreSQL's standard contrib modules, created by a migration as the owner role): points stored as latitude and longitude, a GiST index on `ll_to_earth(latitude, longitude)`, and `earth_box` with `earth_distance` for "within N km" queries. PostGIS shall not be required. | FR-19.1, NFR-3.2 |
| TR-4.13 | Home locations shall be rounded to two decimal places of latitude and longitude (about 1 km) before they are stored. | FR-7.11, NFR-2.11 |
| TR-4.14 | Version 2 shall start a new migration history. Version 1 data is not moved: version 2 starts with an empty database and members are re-invited (owner decision, 2026-12-18). | Assumption 8 |
| TR-4.15 | Removing an event (FR-15.12) shall write its history entries and delete its rows in one transaction, then delete its stored files through the job queue, retried until done, so a failure can't leave files without records or records pointing at missing files. | FR-15.12 |
| TR-4.16 | Audit entries older than the retention period shall be removed by a command-line maintenance command (e.g. `hamcomms purge-audit`) that connects as the owner role, because the application's role can't delete audit rows (TR-4.10). It should run as a monthly scheduled job where the deployment provides the owner's credentials. | FR-15.9, FR-16.3 |

---

## 6. Authentication, Authorization and Security

### 6.1 Authentication

| ID | Requirement | Traces to |
|---|---|---|
| TR-5.1 | Authentication shall use server-side sessions stored in PostgreSQL, identified by a random session ID in a cookie with `HttpOnly`, `Secure` and `SameSite=Lax` attributes. JSON Web Tokens (JWTs) shall not be used for browser sessions. | FR-2.4, FR-2.7, FR-2.8 |
| TR-5.2 | Sessions shall expire after the configured inactivity period and after an absolute maximum lifetime (default 7 days). Deactivating, archiving, closing or changing the password of an account shall end all of its sessions immediately. | FR-2.4, FR-2.7, FR-21.4 |
| TR-5.3 | A new session ID shall be issued on login, to prevent session fixation. | NFR-2.4 |
| TR-5.4 | Passwords shall be hashed with Argon2id (via `@node-rs/argon2`) using OWASP-recommended parameters. | NFR-2.2 |
| TR-5.5 | Passwords shall be at least 12 characters, with no composition rules. New passwords shall be checked against known data breaches using the Have I Been Pwned range API (k-anonymity: only a 5-character hash prefix is sent; if the service is unreachable the check is skipped and logged), and shall not contain the user's name, email or callsign. | NFR-2.4 |
| TR-5.6 | Invitation, invitation-request, password-reset and email tokens shall be generated with a cryptographically secure random generator (at least 128 bits), stored only as SHA-256 hashes, and be single-use and time-limited. | FR-3.3, FR-3.4, NFR-2.8 |
| TR-5.7 | Login, password reset, invitation acceptance and invitation requests shall be rate-limited per IP address and per account or email address. The invitation request form shall also have a hidden trap field; a request that fills it is accepted silently and discarded. No third-party CAPTCHA shall be used. | NFR-2.5, FR-18.11 |
| TR-5.8 | Multi-factor authentication shall use TOTP (RFC 6238), security keys through WebAuthn (W3C Web Authentication, FIDO2), or both, with one-time recovery codes. Security keys shall be a second factor after the password, store only public keys, and be checked against the site's own origin and the key's signature counter. | FR-2.9 |
| TR-5.20 | Event Administrator and Administrator rights shall be granted per request only when the member has a second factor set up (and, for Event Administrators, has accepted the current agreement); otherwise the request is treated as an Operator's. This generalizes version 1's `mfaSetupNeeded()`. | FR-1.14–FR-1.16, FR-2.9 |
| TR-5.21 | Event visibility (Public, Group, Invite only, invitations, and the people who keep access after it narrows) shall be decided by one server-side rule, applied as a database filter by every event list, search, calendar, count, group page and public summary, and as a check by every event page and request. No endpoint shall return or count an event the caller can't see. | FR-4.18–FR-4.23, NFR-2.3 |

### 6.2 Authorization

| ID | Requirement | Traces to |
|---|---|---|
| TR-5.9 | All permission checks shall go through one central authorization module. It shall answer questions of the form "can user *U* perform action *A* on resource *R*?", including event-scoped checks for Event Administrators, Event Coordinators and Event Organizers, group roles, and event visibility. | NFR-2.3 |
| TR-5.10 | Every API route shall declare its required permission. Automated tests shall fail if any route lacks a declaration. | NFR-2.3 |
| TR-5.11 | Contact-information visibility (the two opt-in sharing choices, event manager and Organizer rules) shall be applied on the server when building API responses. Hidden fields shall be left out of the response, not merely hidden in the UI. | FR-1.11, FR-7.8, FR-7.10, FR-10.3, FR-12.2, NFR-2.6 |
| TR-5.12 | Automated tests shall cover the permission matrix: each role, each event scope (own event, group event, other's event), each group role, each event visibility, and each contact-sharing setting. | NFR-2.3 |

### 6.3 Web Security

| ID | Requirement | Traces to |
|---|---|---|
| TR-5.13 | State-changing requests shall be protected against cross-site request forgery with a CSRF token in addition to `SameSite` cookies. | NFR-2.4 |
| TR-5.14 | The server shall send security headers: a strict Content-Security-Policy, HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `frame-ancestors 'none'`. | NFR-2.4 |
| TR-5.15 | Rich-text HTML shall be sanitized on the server against an allow-list (e.g. with `sanitize-html`) before it is stored. | NFR-2.4 |
| TR-5.16 | All database queries shall be parameterized through the ORM or query builder. SQL shall not be built by joining strings. | NFR-2.4 |
| TR-5.17 | Dependencies shall be scanned for known vulnerabilities automatically on every build (e.g. `pnpm audit`, GitHub Dependabot). | NFR-2.4 |
| TR-5.18 | Secrets (database password, session secret, SMTP credentials, MFA key) shall be supplied through environment variables or a secrets file, and never committed to the repository. | |
| TR-5.19 | The role preview (FR-1.13) shall be checked on the server on every request: it shall never give more rights than the Administrator already has, shall refuse every change, and shall end as soon as the Administrator loses the role. Sample data shall live in a separate database schema, so a preview can't read or change live data through it. | FR-1.13, NFR-2.3 |

---

## 7. Email

| ID | Requirement | Traces to |
|---|---|---|
| TR-6.1 | Email shall be sent over SMTP using Nodemailer, so any email provider can be used (see [Hosting.md](Hosting.md) §5). | FR-3.3, FR-2.5, FR-11.6 |
| TR-6.2 | Emails shall be sent through the background job queue and retried on failure. | TR-3.7 |
| TR-6.3 | Email templates shall be plain TypeScript functions that return an HTML version (inline styles, shared layout, all inserted values escaped) and a plain-text version. | |
| TR-6.4 | In development, email shall be captured by a local test mail server (e.g. Mailpit) instead of being sent. | |
| TR-6.5 | The sending domain (hamcomms.org for the public deployment) shall be configured with SPF, DKIM and DMARC records so that invitations are not marked as spam. | FR-3.3 |

---

## 8. File Storage

| ID | Requirement | Traces to |
|---|---|---|
| TR-7.1 | Uploaded files shall be stored through a storage interface with two implementations: local disk, and S3-compatible object storage. The choice shall be a configuration setting. | FR-4.7, FR-13.2, NFR-3.4 |
| TR-7.2 | File metadata (owner, original name, type, size, linked record) shall be stored in the database. Files shall be stored under generated names, never the uploaded file name. | NFR-2.7 |
| TR-7.3 | File type shall be checked from the file's content, not only its extension, against an allow-list (PDF, images, plain text, common office formats). | NFR-2.7 |
| TR-7.4 | Files shall be downloaded only through the API, which checks permissions before serving them. The storage location shall not be publicly accessible. | NFR-2.3 |

---

## 9. Printing, PDF and Data Export

| ID | Requirement | Traces to |
|---|---|---|
| TR-8.1 | Printable schedules shall use a dedicated print stylesheet (`@media print`) that removes navigation, uses black-on-white text, and avoids page breaks inside a station block. | FR-12.1–FR-12.4 |
| TR-8.2 | PDF schedule export shall be generated in the browser with `@react-pdf/renderer`, so the server does not need a headless browser. | FR-12.6, NFR-3.4 |
| TR-8.3 | CSV exports shall be generated on the server, encoded as UTF-8 with a byte-order mark so they open correctly in Excel, and shall escape values to prevent spreadsheet formula injection. | FR-12.6, FR-16.1 |
| TR-8.4 | iCalendar export shall follow RFC 5545 and include the event time zone. | FR-9.4 |

---

## 10. Accessibility Engineering

| ID | Requirement | Traces to |
|---|---|---|
| TR-9.1 | Pages shall use semantic HTML (landmarks, headings in order, real `<button>` and `<a>` elements, labelled form fields). | NFR-1.3 |
| TR-9.2 | Automated accessibility checks (axe-core) shall run in component tests and end-to-end tests. Builds shall fail on serious or critical violations. | NFR-1.3 |
| TR-9.3 | Every page shall be usable with keyboard only, with a visible focus indicator and a "skip to main content" link. | NFR-1.3 |
| TR-9.4 | Form errors shall be announced to screen readers and linked to their fields. | NFR-1.3 |
| TR-9.5 | Key user journeys (request an invitation, accept invitation, find and request an event, assign operators, print schedule, submit report) should be manually tested with a screen reader (NVDA or VoiceOver) before each major release. | NFR-1.3 |
| TR-9.6 | Touch targets shall be at least 24 × 24 CSS pixels. | NFR-1.2, NFR-1.3 |

---

## 11. Testing and Code Quality

| ID | Requirement | Traces to |
|---|---|---|
| TR-10.1 | Unit and integration tests shall use Vitest. Backend integration tests shall run against a real PostgreSQL database (e.g. via Testcontainers), not mocks. | |
| TR-10.2 | Frontend component tests shall use React Testing Library. | |
| TR-10.3 | End-to-end tests shall use Playwright, covering the key journeys in TR-9.5 on desktop and mobile viewport sizes. | NFR-1.1, NFR-1.2 |
| TR-10.4 | Code shall be checked with ESLint and formatted with Prettier. TypeScript type-checking, linting, and tests shall pass before code is merged. | |
| TR-10.5 | A continuous integration pipeline (e.g. GitHub Actions) shall run type-checking, linting, tests, accessibility checks and dependency scanning on every pull request. | |
| TR-10.6 | The repository shall include seed data (sample events of several types and regions, groups, stations, operators and assignments) for development and demonstrations. | |

---

## 12. Deployment and Operations

| ID | Requirement | Traces to |
|---|---|---|
| TR-11.1 | The application shall be packaged as a Docker image that contains the API server and the built frontend files. | NFR-3.4 |
| TR-11.2 | The repository shall include a Docker Compose file that runs the complete production stack (application, PostgreSQL, Caddy) on a single server. | NFR-3.4 |
| TR-11.3 | The application shall also be deployable to a platform-as-a-service with a managed PostgreSQL database, configured only through environment variables (see [Hosting.md](Hosting.md)). | NFR-3.4 |
| TR-11.4 | Caddy (or the hosting platform) shall provide HTTPS with automatically renewed certificates, and redirect HTTP to HTTPS. | NFR-2.1 |
| TR-11.5 | Database migrations shall run automatically, and safely, when a new version starts. | |
| TR-11.6 | All configuration shall come from environment variables, validated at startup. The application shall refuse to start if required settings are missing. Site settings editable in the UI (NFR-3.5) shall be stored in the database. | NFR-3.5 |

### 12.1 Backups and Recovery

| ID | Requirement | Traces to |
|---|---|---|
| TR-11.7 | The database shall be backed up at least daily. In the self-hosted setup this shall be a scheduled `pg_dump` job. With a managed database, the provider's automated backups may be used. | NFR-3.3 |
| TR-11.8 | Backups (database and uploaded files) shall be copied to a separate location from the server, e.g. S3-compatible object storage from a different provider. | NFR-3.3 |
| TR-11.9 | Daily backups shall be kept for 30 days and monthly backups for 12 months (configurable). | NFR-3.3 |
| TR-11.10 | The repository shall include a written restore procedure, and a restore shall be tested at least once before go-live and then at least yearly. | NFR-3.3 |

### 12.2 Logging and Monitoring

| ID | Requirement | Traces to |
|---|---|---|
| TR-11.11 | The application shall write structured JSON logs (Pino) to standard output. Passwords, tokens and session IDs shall never be logged. | NFR-2.4 |
| TR-11.12 | An external uptime monitor should check `/api/health` and alert an Administrator by email if the system is down. | |
| TR-11.13 | Unhandled errors should be reported to an error-tracking service (e.g. self-hosted GlitchTip, or Sentry's free tier). | |

---

## 13. Development Environment

| ID | Requirement | Traces to |
|---|---|---|
| TR-12.1 | A developer shall be able to start the full system locally with one command (e.g. `pnpm dev`), with PostgreSQL and Mailpit running in Docker. | |
| TR-12.2 | The repository shall include a README covering setup, running tests, creating the first Administrator, and deployment. | |
| TR-12.3 | Supported browsers for development and testing shall be the latest two versions of Chrome, Firefox, Safari and Edge. | NFR-1.1 |

### 13.1 Development Role Switcher

A development-only tool for testing the application as each role without creating accounts or logging in and out by hand.

| ID | Requirement | Traces to |
|---|---|---|
| TR-12.4 | A development seed command shall create one test user per role and scope: an Administrator, two Event Administrators (one managing a group), an Event Coordinator of a sample event, an Event Organizer linked to that event, group members, and several Operators with different contact-sharing choices. Test users shall use placeholder details (`N0CALL`-style callsigns, `555-01xx` phone numbers). | FR-1.1 |
| TR-12.5 | In development builds, the web app shall show a role switcher that logs the developer in as any seeded test user with one click, and shows which user and role are active. | FR-1.1 |
| TR-12.6 | The switcher shall create a normal session for the chosen test user, so that every request passes through the real authentication and authorization code. It shall not override roles or skip permission checks. | NFR-2.3 |
| TR-12.7 | The switcher shall exist only in development: its API endpoint shall be registered only when `NODE_ENV` is `development` and `DEV_ROLE_SWITCHER=true`; the server shall refuse to start if `DEV_ROLE_SWITCHER` is set while `NODE_ENV` is `production`; and the web component shall be excluded from production bundles. Automated tests shall confirm the endpoint does not exist in a production configuration. | NFR-2.3, NFR-2.4 |

---

## 14. Outside Services

Every outside service is called from the server, never the browser (NFR-2.10), through a small interface so tests can use a fake and a self-hosted copy can point elsewhere or switch it off. When a service is unavailable the system keeps working (NFR-3.7).

### 14.1 Licence Check

| ID | Requirement | Traces to |
|---|---|---|
| TR-13.1 | U.S. callsigns in invitation requests shall be checked live against callook.info (`https://callook.info/<CALLSIGN>/json`, free, no key; it republishes the FCC's licence data). The request shall time out after 10 seconds, send an identifying `User-Agent` (TR-13.7), and be made once per request, from the job queue. | FR-18.4 |
| TR-13.2 | A licence counts as active when the source reports it valid and unexpired. The name check shall compare the request's name with the licensee's: family name, and given name or its initial, after removing case, accents and punctuation. | FR-18.4 |
| TR-13.3 | *Withdrawn (2026-12-18): there is no local copy of the FCC's licence file.* | — |
| TR-13.4 | When callook.info times out, fails, reports that it is updating, or answers with something unexpected, the request shall go on to vouching or review (FR-18.7). | FR-18.5, NFR-3.7 |
| TR-13.5 | Callsigns shall be recognized as U.S. by the country the requester chose; the format is not used to decide. | FR-18.4 |

### 14.2 Geocoding

| ID | Requirement | Traces to |
|---|---|---|
| TR-13.6 | Places shall be looked up with Nominatim (OpenStreetMap's geocoder), following its usage policy (operations.osmfoundation.org/policies/nominatim): at most one request per second for the whole application (each call reserves the next one-second slot in the database, so the limit holds across processes); no lookup while typing or dragging (TR-2.14); reverse lookups (a point to an address) only when the member asks, through the same limit and cache; no regular or bulk re-geocoding; results cached in the database; and the attribution "© OpenStreetMap contributors" shown wherever a looked-up result is shown. The address of the Nominatim service shall be configurable, so a self-hosted copy can use its own Nominatim or another compatible service. | FR-4.14, FR-7.11, FR-19.1 |
| TR-13.7 | Requests to outside services shall send a `User-Agent` naming the application, its version and the deployment's address (e.g. `HamComms/2.0 (+https://hamcomms.org)`). | TR-13.1, TR-13.6 |
| TR-13.8 | A looked-up event location shall record its point and place: country code, first-level division (name and ISO 3166-2 code), county or district (Nominatim's `county`, or `state_district` where there is no county), and city or town (`city`, `town`, `village` or `municipality`). Event managers can correct them; a manual entry is allowed when the lookup fails. | FR-4.14, NFR-3.7 |

### 14.3 Usage figures

| ID | Requirement | Traces to |
|---|---|---|
| TR-13.9 | The app shall measure its own usage without outside credentials: the database size (`pg_database_size`), stored uploads (the sum of the `files` table's sizes), stored backups (a listing of the backup store, total size and count), emails sent per calendar month (a counter the email worker increments, since the job queue deletes finished jobs after a few days), and record counts. Listings of storage shall be cached for at least an hour. | FR-16.5 |
| TR-13.10 | R2 figures, when configured, shall come from Cloudflare's GraphQL Analytics API (`r2StorageAdaptiveGroups`, `r2OperationsAdaptiveGroups`) with an account ID and an API token limited to reading account analytics, cached for at least an hour, with a 10-second timeout; anything unexpected counts as unavailable and the page says so (NFR-3.7). | FR-16.7 |
| TR-13.11 | No credential that can change the hosting (for example a Render API key, which can delete services) shall be stored in the app's configuration. CPU, memory and bandwidth stay in the hosting provider's dashboard. | FR-16.7, NFR-2.4 |

### 14.4 Maps

| ID | Requirement | Satisfies |
|---|---|---|
| TR-13.12 | Maps shall be drawn in the browser with MapLibre GL JS (BSD-3-Clause), loaded on demand only on pages that show a map, from vector tiles in the PMTiles format (one file read with HTTP range requests through the `pmtiles` library) built from OpenStreetMap data (Protomaps' daily builds), with the Protomaps basemap styles in light and dark flavours coloured from the `--ro-*` tokens. The attribution "© OpenStreetMap contributors" shall be shown on every map. | FR-4.25, FR-5.8, NFR-2.10 |
| TR-13.13 | The tiles, map fonts (glyphs) and symbols (sprites) shall reach browsers only from the deployment's own domain: passed through by the app at `/api/map-data/` from a private S3-compatible bucket (on hamcomms.org: a Cloudflare R2 bucket, read with a read-only token; `MAP_TILES_S3_*`), or served by the app from a file on its own disk (`MAP_TILES_FILE`), in both cases range requests included and nothing but the tile file, `fonts/` and `sprites/`; or, where the operator controls a domain served by the storage itself, from that public bucket (`MAP_TILES_URL`, whose origin alone is added to the page CSP's `connect-src`, with a CORS rule for the app's origin). With none set, maps are off and every place is entered as text. MapLibre's worker shall be served from the app, with no `blob:` or `eval` allowance beyond the existing ones. | NFR-2.4, NFR-2.10, NFR-3.7 |
| TR-13.14 | Tests shall never fetch map data from outside: API tests use a small tile file made for the tests, web tests replace the map with a stand-in (jsdom has no WebGL), and browser tests use a small regional extract or maps off. Development uses a regional extract downloaded once into a git-ignored folder. | TR-10 |
| TR-13.15 | Map data shall be refreshed by the owner, occasionally, by replacing the tile file; nothing downloads it on a schedule. | NFR-3.4 |
| TR-13.16 | Map data the app passes through or serves (`MAP_TILES_S3_*`, `MAP_TILES_FILE`) shall be limited so that it serves maps on the deployment's own pages and can't be downloaded in bulk through the deployment, which would use its bandwidth: (a) the tile file answers only a single closed byte range of at most 4 MiB (no request without a range, no open-ended or multiple ranges), larger than any tile or directory a map asks for; (b) each network address may make at most 1,200 map data requests a minute; (c) each network address may receive at most 1 GB of map data an hour. Answers beyond a limit are 416 (a range too large or open) or 429 (too many requests or bytes) and show as missing map pieces until the limit resets; nothing else in the app is affected. Browsers on other sites are already refused by `Cross-Origin-Resource-Policy: same-origin` and the absence of CORS headers. The limits count per app process (in memory). | NFR-2.4, NFR-2.10, NFR-3.2 |
| TR-13.17 | The R2 cost estimate (FR-16.8) shall take its prices from configuration, each optional with a default: `R2_STORAGE_PRICE_PER_GB` (0.0185, US dollars per GB-month), `R2_FREE_STORAGE_GB` (10), `R2_CLASS_A_PRICE_PER_MILLION` (4.50), `R2_FREE_CLASS_A_MILLIONS` (1), `R2_CLASS_B_PRICE_PER_MILLION` (0.36) and `R2_FREE_CLASS_B_MILLIONS` (10), checked at start-up as non-negative numbers. A GB is 1,024³ bytes, as elsewhere on the Usage page. Cloudflare's storage figure is the month's largest stored size (`r2StorageAdaptiveGroups`), so the estimate may be slightly high in a month when storage grew; without Cloudflare's figures, storage is the uploads and backups the app already measures (TR-13.9) plus the map file's size (one HEAD request to the map bucket, cached like the other listings, when maps come from a bucket). | FR-16.8 |

---

## 15. Technology Summary

| Area | Choice | License |
|---|---|---|
| Language | TypeScript | Apache 2.0 |
| Frontend framework | React 19 + Vite | MIT |
| Styling | Tailwind CSS v4 | MIT |
| UI primitives | Radix UI or React Aria | MIT / Apache 2.0 |
| Routing / data | React Router, TanStack Query | MIT |
| Forms / validation | React Hook Form, Zod | MIT |
| Backend runtime | Node.js LTS | MIT |
| HTTP server | Fastify | MIT |
| Database | PostgreSQL 17+ | PostgreSQL License (free, permissive) |
| ORM / migrations | Drizzle ORM | Apache 2.0 |
| Job queue | pg-boss | MIT |
| Password hashing | Argon2id (`@node-rs/argon2`) | MIT |
| Email | Nodemailer, plain TypeScript templates | MIT |
| Distance search | PostgreSQL `cube` and `earthdistance` | PostgreSQL License |
| Licence check | callook.info (live) | Public data |
| Geocoding | Nominatim (OpenStreetMap) | Data © OpenStreetMap contributors, ODbL |
| PDF | `@react-pdf/renderer` | MIT |
| Testing | Vitest, React Testing Library, Playwright, axe-core | MIT / Apache 2.0 / MPL 2.0 |
| Reverse proxy / TLS | Caddy | Apache 2.0 |
| Packaging | Docker, Docker Compose | Apache 2.0 |
