# RaceOrg

A secure, web-based platform for coordinating the volunteer amateur (ham) radio operators who provide communications support at ultra-marathons and similar races. It tracks races and their stations, operator profiles and gear, requests to work, staffing, printable schedules, after-action reports and participation history.

> **Status:** early development. See the [implementation plan](Docs/ImplementationPlan.md) for progress.

## Documentation

| Document                                                | Contents                                      |
| ------------------------------------------------------- | --------------------------------------------- |
| [Requirements](Docs/Requirements.md)                    | What the system does                          |
| [Technical requirements](Docs/TechnicalRequirements.md) | Stack, architecture and engineering standards |
| [UI style guide](Docs/UIStyleGuide.md)                  | Colors, type, icons and components            |
| [Hosting](Docs/Hosting.md)                              | Hosting options and costs                     |
| [Implementation plan](Docs/ImplementationPlan.md)       | Phased build plan and progress                |

## Prerequisites

- **Node.js 24** (see `.nvmrc`; with nvm: `nvm use`)
- **pnpm** (enable with `corepack enable pnpm`; the version is pinned in `package.json`)
- **Docker** with the Compose plugin, runnable without `sudo`

## Getting Started

```bash
git clone git@github.com:sbman/RaceOrg.git
cd RaceOrg
pnpm install
cp .env.example .env
pnpm dev
```

`pnpm dev` starts PostgreSQL and Mailpit in Docker, then runs the API and the web app:

| Service                  | URL                                                               |
| ------------------------ | ----------------------------------------------------------------- |
| Web app                  | http://localhost:5173                                             |
| API                      | http://localhost:3000 (also proxied at http://localhost:5173/api) |
| Mailpit (captured email) | http://localhost:8025                                             |
| PostgreSQL               | `localhost:5432`, user `raceorg`, password `raceorg_dev`          |

## Commands

| Command                                   | Purpose                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `pnpm dev`                                | Start Docker services and run the API and web app with live reload         |
| `pnpm services:up` / `pnpm services:down` | Start or stop the Docker services only                                     |
| `pnpm check`                              | Run everything CI runs: type-check, lint, formatting, tests, license check |
| `pnpm test`                               | Run all tests                                                              |
| `pnpm typecheck`                          | Type-check all packages                                                    |
| `pnpm lint`                               | Lint all code                                                              |
| `pnpm format`                             | Format all code with Prettier                                              |
| `pnpm build`                              | Build all packages                                                         |
| `pnpm check:licenses`                     | Confirm every dependency's license is compatible with AGPL-3.0             |

## Repository Layout

```
apps/web/          React frontend
apps/api/          Fastify API server
packages/shared/   Validation schemas, types and constants shared by web and api
Docs/              Requirements, plans and the UI style guide
tools/             Project scripts
```

## License

RaceOrg is free software, licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). If you run a modified version on a server that others use, you must make your modified source code available to those users.
