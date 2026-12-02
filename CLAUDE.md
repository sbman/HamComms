# CLAUDE.md — RaceOrg

Project notes and decision log for RaceOrg. Read this first in every session.

## What RaceOrg Is

A secure, web-based platform for coordinating volunteer amateur (ham) radio operators who provide communications at ultra-marathons and similar races. It tracks races and their stations, operator profiles and gear, requests to work, staffing assignments, printable schedules, after-action reports, and participation history. It is built for one organization but must not contain anything region-specific.

## Key Documents

| Document | Purpose |
|---|---|
| [Docs/Requirements.md](Docs/Requirements.md) | Functional and non-functional requirements (`FR-x.y`, `NFR-x.y`) |
| [Docs/TechnicalRequirements.md](Docs/TechnicalRequirements.md) | Stack, architecture and engineering standards (`TR-x.y`) |
| [Docs/UIStyleGuide.md](Docs/UIStyleGuide.md) | Colors, type, icons, components, the VFO knob, Tailwind setup |
| [Docs/Hosting.md](Docs/Hosting.md) | Hosting options and costs |
| [Docs/ImplementationPlan.md](Docs/ImplementationPlan.md) | Phased build plan with task checklists: **the current state of work** |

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
- **Backend:** Node.js LTS, Fastify, Drizzle ORM, PostgreSQL 17+, pg-boss (job queue in PostgreSQL), Nodemailer with React Email, Pino logging.
- **Auth:** server-side sessions in HttpOnly cookies (no JWTs), Argon2id password hashing, invitation-only accounts.
- **Testing:** Vitest, React Testing Library, Testcontainers (real PostgreSQL), Playwright, axe-core.
- **Deployment:** Docker image; planned hosting on Render (web service + PostgreSQL) with Cloudflare for DNS and R2 storage.

## Repository Layout

```
apps/web/          React frontend (placeholder until Phase 2)
apps/api/          Fastify backend (placeholder until Phase 1)
packages/shared/   Zod schemas, types, constants shared by web and api
Docs/              Requirements, plans, style guide
Docs/ui-assets/    Icons (production SVGs) and style guide reference images
tools/             Project scripts (license check, UI asset generator)
.github/           CI workflow and Dependabot configuration
```

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start PostgreSQL and Mailpit (Docker), then the API (:3000) and web app (:5173) with live reload |
| `pnpm services:up` / `pnpm services:down` | Start or stop the Docker services only |
| `pnpm check` | Everything CI runs: type-check, lint, formatting, tests, license check. **Run before declaring work done.** |
| `pnpm test` / `pnpm typecheck` / `pnpm lint` / `pnpm format` | Individual checks; `pnpm format` fixes formatting |
| `pnpm build` | Build all packages |
| `pnpm check:licenses` | Fail if any dependency's license isn't AGPL-3.0 compatible |
| `pnpm --filter @raceorg/<api\|web\|shared> <script>` | Run a script in one package |
| `python3 tools/generate_ui_assets.py` | Regenerate the style guide reference images and icon files from the color tokens in the script |

Mailpit web UI (captured email): http://localhost:8025. Database: `postgres://raceorg:raceorg_dev@127.0.0.1:5432/raceorg`.

### Development Machine Notes

- An older Node (v22) at `~/.local/bin/node` comes first on the PATH in non-interactive shells. Prefix commands with `export PATH=$HOME/.nvm/versions/node/v24.23.0/bin:$PATH` (or `nvm use`) so Node 24 and pnpm are used.
- Shells started before the owner joined the `docker` group can't reach Docker; wrap Docker commands as `sg docker -c "…"` in that case.
- Don't use `pkill -f` with a pattern that also matches your own command line (it kills the shell running it).

## Conventions

- Reference requirement IDs in test names where a test proves a requirement, e.g. `it('FR-5.4 rejects a station that closes before it opens')`.
- Validation schemas live in `packages/shared` and are used by both the frontend and the backend.
- Store times as `timestamptz` (UTC); every race has an IANA time zone; display in the race's local time.
- Callsigns are stored and displayed in uppercase.
- Placeholder data uses `N0CALL`-style callsigns and `555-01xx` phone numbers, never real people's details.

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
| 2026-12-01 | Git repository on branch `main`; owner makes the commits at the end of each phase | Owner preference |
| 2026-12-01 | GitHub repository `sbman/RaceOrg` (remote `origin`), private for now; may be made public later | Owner decision. Keep secrets and personal data out of the repo so it can go public safely |
| 2026-12-01 | License: AGPL-3.0-or-later. Dependencies must be AGPL-compatible, enforced by `pnpm check:licenses` in CI | Owner chose AGPL-3.0; "or later" is the FSF's recommended form. The owner holds copyright and can relicense their own code |
| 2026-12-01 | TypeScript 6.0, not 7 | typescript-eslint supports TypeScript only up to 6.0; revisit when it supports 7 |
| 2026-12-01 | PostgreSQL 18 in development (TR-4.1 requires 17+) | Current stable release; longer support window |
| 2026-12-01 | `packages/shared` exports TypeScript source; no separate build step | Simpler workspace; Vite and tsx compile it directly |
| 2026-12-01 | Placeholder data never uses real people's details: `N0CALL`-style callsigns, `555-01xx` phone numbers | Privacy; the repo may become public |
| 2026-12-02 | Dependabot does not propose major upgrades of `@types/node`, TypeScript or PostgreSQL; those are upgraded deliberately | `@types/node` must match the Node version we run (24); TypeScript 7 breaks typescript-eslint; PostgreSQL majors need data migration and hosting support. Declined PRs #1–#3 |

## Open Items

- None.

## Reference

- **Design canvas:** https://claude.ai/artifact/4fB7x1TiKuE9sR7H6QWFNC (Direction D is the approved design; private until shared).
