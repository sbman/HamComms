# HamComms

A secure, web-based hub for the volunteer amateur (ham) radio operators who provide communications at public events of every kind: foot races, bicycle rides, parades, emergency exercises and more. Operators find events and ask to work them; Event Administrators, teams and verified clubs organize them: stations, requests, staffing, printable schedules, after-action reports and participation history. It runs at [hamcomms.org](https://hamcomms.org), and anyone can host their own copy.

HamComms is a collaboration between Jason Parr (KB3ERS), whose idea it is, and Scott Winn (W9ACW), who built it.

> **Status:** version 1 (RaceOrg, one organization's races) is tagged `v1.0.0`. Version 2, HamComms, was released as `v2.0.0` and runs at hamcomms.org from `main`; work happens on a branch per phase or feature, merged by pull request (see the [implementation plan](Docs/ImplementationPlan.md)).

## Documentation

| Document                                                | Contents                                      |
| ------------------------------------------------------- | --------------------------------------------- |
| [Requirements](Docs/Requirements.md)                    | What the system does                          |
| [Technical requirements](Docs/TechnicalRequirements.md) | Stack, architecture and engineering standards |
| [UI style guide](Docs/UIStyleGuide.md)                  | Colors, type, icons and components            |
| [Hosting](Docs/Hosting.md)                              | Hosting options and costs                     |
| [Deployment](Docs/Deployment.md)                        | Setting up production, backups and monitoring |
| [Administrator guide](Docs/AdministratorGuide.md)       | Running HamComms for the organization         |
| [Implementation plan](Docs/ImplementationPlan.md)       | Phased build plan and progress                |

## Prerequisites

- **Node.js 24** (see `.nvmrc`; with nvm: `nvm use`)
- **pnpm** (enable with `corepack enable pnpm`; the version is pinned in `package.json`)
- **Docker** with the Compose plugin, runnable without `sudo`

## Getting Started

```bash
git clone git@github.com:sbman/HamComms.git
cd HamComms
pnpm install
cp .env.example .env
pnpm dev
```

`pnpm dev` starts PostgreSQL and Mailpit in Docker, applies database migrations, then runs the API and the web app:

| Service                         | URL                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Web app                         | http://localhost:5173                                                                                                            |
| Component gallery (development) | http://localhost:5173/dev/gallery                                                                                                |
| API                             | http://localhost:3000 (also proxied at http://localhost:5173/api)                                                                |
| API docs (Swagger UI)           | http://localhost:3000/api/docs                                                                                                   |
| Mailpit (captured email)        | http://localhost:8025                                                                                                            |
| PostgreSQL                      | `localhost:5432`, database `hamcomms`; the app uses role `hamcomms_app`, migrations use `hamcomms` (passwords in `.env.example`) |

## Signing In During Development

Run `pnpm db:seed` once (and again any time) to create test users for every role, all with the password `radio-check-one-two`:

| Email                                             | Role                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| admin@hamcomms.test                               | Administrator (two-step sign-in, see below)                                                  |
| eventadmin1@hamcomms.test                         | Event Administrator who owns "Ridgeline 100K", "Desert Sky 50K" and "Coastal Comms Exercise" |
| eventadmin2@hamcomms.test                         | Event Administrator who owns "Canyon Rim 50" and "Harbour Lights Parade"                     |
| coordinator@hamcomms.test                         | Event Coordinator of the "Ridgeline 100K" sample event                                       |
| organizer@hamcomms.test                           | Event Organizer linked to that event                                                         |
| operator1@hamcomms.test – operator3@hamcomms.test | Operators with some sample gear (operator2 has contact sharing off)                          |

The seed also creates sample events: **Ridgeline 100K** (six stations with required gear, documentation, guidelines and an organizer contact), **Canyon Rim 50** (another Event Administrator's, with no Coordinator or Organizer, to show how event roles limit access) **Desert Sky 50K** (eight weeks ago, with a report), **Harbour Lights Parade** (a parade in British Columbia, Canada) and **Coastal Comms Exercise** (an Invite only emergency exercise in England; only `operator1` is invited, so other operators don't see it) and **Club Field Day** (for members of the club below only).

It also creates three groups: the verified club **Ridgeline Amateur Radio Club** (run by `eventadmin1`; `operator1`, `operator2` and `coordinator` are members), the open team **Front Range Volunteers** (run by `eventadmin2`), and **Canyon Valley ARC**, a team whose club application is waiting for an Administrator.

Administrators and Event Administrators must use two-step sign-in, so the seeded `admin` and `eventadmin` accounts have it. To sign in with the form, add the authenticator secret the seed prints to an authenticator app, or use a recovery code such as `admin-code-01` (`<name>-code-01` to `-40`; each works once until you seed again).

With `DEV_ROLE_SWITCHER=true` in `.env` (the default in `.env.example`), a **Dev** button in the top bar signs you in as any of them with one click, without the second step. It exists only in development builds.

Administrators can also see the app as another role, in any build, from **Administration › Role preview**: an Operator, an Event Administrator, or an Event Coordinator or Event Organizer of a chosen event, with live data; or any role with built-in sample data (made-up people and events, kept in the database's `sample` schema, rebuilt by `pnpm db:migrate`). A preview is read-only.

To create a real first Administrator on a new installation, run `pnpm admin:invite you@example.org` and open the printed link. Their Administrator rights start once they set up two-step sign-in.

## Commands

| Command                                        | Purpose                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm dev`                                     | Start Docker services, migrate the database, and run the API and web app with live reload   |
| `pnpm services:up` / `pnpm services:down`      | Start or stop the Docker services only                                                      |
| `pnpm check`                                   | Run everything CI runs: type-check, lint, formatting, tests, license check                  |
| `pnpm test`                                    | Run all tests (API tests start a temporary PostgreSQL container, so Docker must be running) |
| `pnpm typecheck` / `pnpm lint` / `pnpm format` | Individual checks; `pnpm format` fixes formatting                                           |
| `pnpm build`                                   | Build all packages                                                                          |
| `pnpm db:migrate`                              | Apply database migrations                                                                   |
| `pnpm db:generate --name <name>`               | Create a migration from changes in `apps/api/src/db/schema/`                                |
| `pnpm db:seed`                                 | Create the development test users and sample event (see above)                              |
| `pnpm admin:invite <email>`                    | Create an Administrator invitation and print its link                                       |
| `pnpm db:studio`                               | Browse and edit the local database in Drizzle Studio                                        |
| `pnpm db:reset`                                | Delete the local database and recreate it from migrations                                   |
| `pnpm email:test [address]`                    | Send a test email (appears in Mailpit)                                                      |
| `pnpm test:e2e` / `pnpm test:e2e:prod`         | Browser tests against the dev servers, or against the production build                      |
| `pnpm backup:now` / `pnpm backup:restore`      | Run a backup now, or list and restore backups (needs `pg_dump`/`pg_restore`)                |
| `pnpm check:licenses`                          | Confirm every dependency's license is compatible with AGPL-3.0                              |

## Debugging in VS Code

Open the repository folder in VS Code and install the recommended extensions when prompted (ESLint, Prettier, Vitest, Tailwind CSS, Container Tools).

**Run and Debug** panel (Ctrl+Shift+D):

| Configuration                  | What it does                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **Full stack: API + Web**      | Starts everything below together. Breakpoints work in both API and browser code.                      |
| **API: Debug**                 | Starts Docker services, migrates, and runs the API under the debugger. Restarts when you save a file. |
| **Web: Debug in Chrome**       | Starts the Vite dev server and opens Chrome with the debugger attached.                               |
| **Tests: Debug current file**  | Runs the test file open in the editor under the debugger.                                             |
| **Script: Debug current file** | Runs the TypeScript file open in the editor (e.g. a script in `apps/api/src/scripts/`).               |

The **Testing** panel (beaker icon, from the Vitest extension) lists every test; click to run or debug one.

**Tasks** (Terminal → Run Task…): start/stop services, migrate, generate a migration, reset the database, open Drizzle Studio, send a test email, and run the full check.

## Deployment

HamComms ships as one Docker image (`Dockerfile`): the API, which also serves the built web app, configured entirely through environment variables. [Docs/Deployment.md](Docs/Deployment.md) covers everything needed to run it in production:

- **Render and Cloudflare (recommended):** the `render.yaml` blueprint, with uploads and backups in Cloudflare R2.
- **Self-hosting:** Docker Compose with PostgreSQL, and HTTPS from Caddy in the stack or from a reverse proxy you already run, such as nginx (`deploy/`).
- **Running it:** email setup, daily backups and restoring, uptime monitoring and error tracking, and the go-live checklist.

## Repository Layout

```
apps/web/          React frontend
apps/api/          Fastify API server
packages/shared/   Validation schemas, types and constants shared by web and api
docker/            Development database setup; the image's `hamcomms` command
deploy/            Self-hosting: Docker Compose (app, PostgreSQL, optional Caddy)
Docs/              Requirements, plans and the UI style guide
tools/             Project scripts
```

## Contributing

Issues and pull requests are welcome. Before you start on something large, open an issue to talk it over.

- Read [CLAUDE.md](CLAUDE.md) (the project's conventions and decision log) and the [requirements](Docs/Requirements.md); changes that alter a requirement need agreement first.
- `pnpm check` must pass, and new behaviour needs tests (cite the requirement ID in the test name where there is one).
- By contributing, you agree that your contribution is licensed under the project's licence, AGPL-3.0-or-later.

## Reporting Security Problems

Please don't open a public issue for a security problem. Report it privately through the repository's **Security** tab (**Report a vulnerability**), and you'll get an answer there.

## License

HamComms is free software, licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). If you run a modified version on a server that others use, you must make your modified source code available to those users: set `SOURCE_CODE_URL` to where your version's source is published, and HamComms links to it from every page. The third-party packages it ships, and their licences, are listed at `/third-party-licenses.txt` on any running copy.
