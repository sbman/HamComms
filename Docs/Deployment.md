# HamComms — Deployment, Backups and Monitoring

**Version:** 0.2
**Date:** 2026-12-18
**Related:** [Hosting.md](Hosting.md), [TechnicalRequirements.md](TechnicalRequirements.md) §11, [AdministratorGuide.md](AdministratorGuide.md)

This guide is for whoever sets up and looks after the HamComms server. It covers:

- the two supported ways to run HamComms;
- every setting;
- email, backups, restoring and monitoring;
- the go-live checklist.

---

## 1. What Runs in Production

HamComms is one Docker image (`Dockerfile` at the repository root). The image contains:

- **the API**, which also serves the web app, so the site is one address;
- **the database tools** `pg_dump` and `pg_restore`, used for backups;
- **the `hamcomms` command**, the image's entry point. `hamcomms server` (the default) applies database migrations, then starts the app. Its other commands run the maintenance scripts (§7).

Around the image you need:

| Part | Render (recommended, §3) | Self-hosted (§4) |
|---|---|---|
| App | Render web service, Starter plan | `app` container |
| PostgreSQL 17+ | Render PostgreSQL | `postgres` container |
| HTTPS | Render | Caddy container, or your own proxy (e.g. nginx) |
| Uploaded files | Cloudflare R2 bucket | `data` volume, or R2 |
| Backups | Second R2 bucket | Second R2 bucket |
| Email | Transactional email provider | Same |
| Domain and DNS | Cloudflare | Cloudflare or any provider |

The app needs no other services: the job queue (email and backups) lives in PostgreSQL.

The migrations create two of PostgreSQL's standard contrib extensions, `cube` and `earthdistance`, for distance search (TR-4.12). Both are "trusted" extensions, so the database owner role can create them without superuser rights; Render PostgreSQL and the official `postgres` image include them. PostGIS isn't needed.

---

## 2. Settings

All settings are environment variables, checked when the app starts (TR-11.6). If one is missing or wrong, the app refuses to start and the log names it. Keep secret values out of the repository (TR-5.18).

### 2.1 Required

| Setting | Example | Notes |
|---|---|---|
| `APP_URL` | `https://hamcomms.example.org` | The public address, used in email links. Security keys are tied to its host name: if it changes, everyone's keys stop working and must be added again (recovery codes and authenticator apps keep working) |
| `MIGRATION_DATABASE_URL` | `postgres://hamcomms:…@host:5432/hamcomms` | The database owner. Runs migrations and backups |
| `DATABASE_APP_ROLE` | `hamcomms_app` | The restricted role the app signs in as (TR-4.11) |
| `DATABASE_APP_PASSWORD` | (generated) | The app role's password. Migrations create the role with it |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | `smtp-relay.example.net`, `587`, … | From the email provider (§5). Set `SMTP_SECURE=true` for port 465 |
| `MFA_SECRET_KEY` | `openssl rand -base64 32` | Encrypts two-step sign-in secrets (TR-5.8). Set it before anyone turns two-step sign-in on, and never change it afterwards: existing set-ups would stop working |

Instead of `DATABASE_APP_PASSWORD`, you can give the app's full connection as `DATABASE_URL`.

### 2.2 Storage and backups

| Setting | Default | Notes |
|---|---|---|
| `STORAGE_DRIVER` | `local` | `local` keeps uploads on disk under `STORAGE_LOCAL_PATH` (`/data/uploads` in the image). `s3` uses S3-compatible storage |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | — | Required when `STORAGE_DRIVER=s3`. `S3_REGION` defaults to `auto` (right for R2). The bucket must be private |
| `BACKUP_DRIVER` | `none` | `s3` for production. `local` writes to `BACKUP_LOCAL_PATH`, useful only if that path is a disk off the server |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | — | Required when `BACKUP_DRIVER=s3`. Use a different bucket from uploads |
| `BACKUP_SCHEDULE` | `30 9 * * *` | Cron, in UTC. The default, 09:30 UTC, is night-time in the Americas |
| `BACKUP_KEEP_DAILY` / `BACKUP_KEEP_MONTHLY` | `30` / `12` | TR-11.9 |

### 2.3 Optional

| Setting | Default | Notes |
|---|---|---|
| `TRUST_PROXY_HOPS` | `0` | Proxies in front of the app: `2` on Render (its Cloudflare-based edge and its load balancer; `render.yaml` sets it), `1` behind Caddy or one nginx (§4.2). Needed for correct client addresses in rate limits and logs: check that the log's `remoteAddress` for your own request is your address |
| `ERROR_TRACKING_DSN` | — | Sentry or GlitchTip project DSN (§8.2) |
| `GEOCODER_URL` | `https://nominatim.openstreetmap.org` | Place lookups for event locations (Nominatim, under its usage policy: one request a second for the whole app, results cached). Point it at your own Nominatim, or `off` to have regions typed by hand |
| `MAP_TILES_S3_ENDPOINT`, `MAP_TILES_S3_BUCKET`, `MAP_TILES_S3_ACCESS_KEY_ID`, `MAP_TILES_S3_SECRET_ACCESS_KEY` | — | Maps (TR-13.13): a private bucket holding the world PMTiles file and `fonts/` and `sprites/`, which the app passes through at `/api/map-data/` (§3.2a). All four together; a read-only token is enough. `MAP_TILES_S3_KEY` names the file (default `planet.pmtiles`), `MAP_TILES_S3_REGION` defaults to `auto` |
| `MAP_TILES_URL` | — | Instead: the public address of the PMTiles file on a domain served by the storage itself (needs that domain's DNS at the storage provider, e.g. Cloudflare), with `fonts/` and `sprites/` beside it and a CORS rule for the app's origin. Its origin is added to the page's CSP |
| `MAP_TILES_FILE` | — | Or a PMTiles file on the app's own disk, served by the app with its `fonts/` and `sprites/` beside it (§4.4). With neither set, maps are off and places are entered as text |
| `LICENCE_LOOKUP_URL` | `https://callook.info` | Live licence check for U.S. callsigns in requests to join (TR-13.1). `off` turns it off; requests then go to vouching or review |
| `MIGRATE_ON_START` | `true` | Set `false` to run migrations yourself |
| `UPLOAD_MAX_MB` | `20` | Largest upload |
| `SESSION_MAX_AGE_DAYS` | `7` | Sessions end after this long, active or not |
| `AUTH_RATE_LIMIT_PER_MINUTE` | `10` | Sign-in, reset and invitation requests per minute per address |
| `PASSWORD_BREACH_CHECK` | `true` | Checks new passwords against Have I Been Pwned. Only a 5-character hash prefix is sent |
| `LOG_LEVEL` | `info` | JSON logs to standard output (TR-11.11) |
| `SOURCE_CODE_URL` | `https://github.com/sbman/HamComms` | Where this copy's source code is published, linked from About and every page's footer. The AGPL requires a modified copy run for others to link to its own source |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ANALYTICS_TOKEN` | — | Optional, together: R2 storage and operations on **Administration › Usage** (FR-16.7). See §8.4 for creating a token that can only read analytics |
| `R2_STORAGE_PRICE_PER_GB`, `R2_FREE_STORAGE_GB` | `0.0185`, `10` | The R2 cost estimate on **Administration › Usage** (FR-16.8): US dollars per GB-month, and the free GB a month. Change them if Cloudflare's prices change |
| `R2_CLASS_A_PRICE_PER_MILLION`, `R2_FREE_CLASS_A_MILLIONS` | `4.50`, `1` | The same for Class A operations (writes and lists): dollars per million, and the free millions a month |
| `R2_CLASS_B_PRICE_PER_MILLION`, `R2_FREE_CLASS_B_MILLIONS` | `0.36`, `10` | The same for Class B operations (reads) |

Organization settings (name, logo, time zone, T-shirt sizes, timeouts, invitation limits, retention periods) are not environment variables. Administrators change them on the **Settings** page.

The two outside services, place lookup (`GEOCODER_URL`) and the licence check (`LICENCE_LOOKUP_URL`), identify themselves with `APP_URL` in the User-Agent and time out after 10 seconds. When one is down, slow or answers with something unexpected, HamComms carries on without it: regions are typed by hand, and requests to join go to vouching or Administrator review (NFR-3.7).

---

## 3. Render and Cloudflare (Recommended)

This is the "least maintenance" option in [Hosting.md](Hosting.md): about $13–26 a month, with no server to patch. Do the steps in order; each one gives you values the next needs.

### 3.1 Domain and Cloudflare

1. Register the domain with any registrar, and use its DNS or Cloudflare's (hamcomms.org uses Namecheap's DNS). Cloudflare is still needed for R2 storage (§3.2).
2. Keep the registrar, DNS and Cloudflare logins with the organization, not one person. For example, use a shared mailbox and give a second Administrator access.

### 3.2 Cloudflare R2 buckets

1. In Cloudflare, open **R2** and create two buckets:
   - `hamcomms-uploads`, for uploaded files;
   - `hamcomms-backups`, for backups.

   Leave both private: no public access and no custom domain. Files are served only through the app, which checks permissions (TR-7.4).
2. Under **R2 › Manage API tokens**, create a token limited to `hamcomms-tiles` with **Object Read only**, for the app (step 5).
3. Copy the map data into the bucket with the temporary **map-copy Worker** (`tools/map-copy-worker/`). It runs in your Cloudflare account, fetches Protomaps' latest world build (`https://build.protomaps.com/<build>`, listed in `https://build-metadata.protomaps.dev/builds.json`) piece by piece and writes it into the bucket as `planet.pmtiles`, with the fonts and sprites from `protomaps/basemaps-assets` beside it. The 140 GB moves inside Cloudflare, not through your own connection. From a clone of the repository:

   ```bash
   pnpm maps:worker login                   # opens the browser to sign in to Cloudflare
   pnpm maps:worker deploy                  # prints the Worker's address, https://hamcomms-map-copy.<your-subdomain>.workers.dev
   (umask 077; openssl rand -hex 32 > data/maps/copy-secret)    # a secret in a file, so nothing is pasted
   pnpm maps:worker secret put COPY_SECRET < data/maps/copy-secret
   pnpm maps:copy https://hamcomms-map-copy.<your-subdomain>.workers.dev
   pnpm maps:worker delete; rm data/maps/copy-secret             # when it's done
   ```

   `pnpm maps:worker` is Cloudflare's `wrangler` (fetched on demand) in the Worker's folder; the first deploy may ask you to choose a `workers.dev` subdomain. The Worker can only write to `hamcomms-tiles` (its `wrangler.toml`; change `bucket_name` there if yours differs), only copies from Protomaps and `basemaps-assets`, and refuses any request without the secret (pasting it into prompts can add invisible characters, hence the file). `pnpm maps:copy` reads the secret from `data/maps/copy-secret` (or `MAP_COPY_SECRET`, or asks for it), and copies 256 MB parts six at a time; its progress is kept in `data/maps/copy-state.json`, so if it stops, run the same command again and it carries on with the parts not yet copied (R2 drops an unfinished upload after about 7 days). `MAP_BUILD=20261220.pmtiles` picks a build, and `--assets-only` copies only the fonts and sprites. On Workers' free plan each request has a small CPU allowance; the parts are streamed straight through, which should stay within it, but if parts fail with Cloudflare error 1102, the Workers Paid plan ($5 a month, cancel afterwards) lifts it.
4. Check the bucket in the dashboard: `planet.pmtiles` (about 140 GB), `fonts/` and `sprites/`.

   **Without the Worker:** download the file to your own machine with `pnpm maps:download` (about 140 GB free needed; resumable; checked against the build's checksum), then upload it with `pnpm maps:upload`, which asks for the endpoint and the keys of a second token with **Object Read & Write** on the bucket, and sends 256 MB parts that resume when run again (`<file>.upload.json`), then the fonts and sprites (Docker or `rclone` needed). `--file PATH` uploads a `.pmtiles` file you already have, `--stream` copies from Protomaps through your machine without keeping it (not resumable). This depends on your upload speed: at a few MB/s it takes a day or more.
5. On Render, set `MAP_TILES_S3_ENDPOINT` (the same `https://<account-id>.r2.cloudflarestorage.com` as the others), `MAP_TILES_S3_BUCKET=hamcomms-tiles`, and the read-only token's `MAP_TILES_S3_ACCESS_KEY_ID` and `MAP_TILES_S3_SECRET_ACCESS_KEY`, then redeploy. A page with a map should show it; the browser's developer tools show range requests to `/api/map-data/` and nothing to any other site.

**Refreshing (TR-13.15):** a few times a year is plenty: run step 3 again (deploy the Worker, `pnpm maps:copy`, delete the Worker), which replaces `planet.pmtiles` with the latest build; the app keeps serving the old file until the new one is complete. Browsers may keep pieces of the old one for up to a day. Nothing downloads it automatically.

**Cost:** about $2.25 a month for the map file's 131 GB of R2 storage past the free 10 GB (**Administration › Usage** shows the month's estimate, FR-16.8); R2 doesn't charge for the app reading it, and each piece a browser asks for is one Class B (read) operation, of which 10 million a month are free. Map data also counts towards the web service's outgoing bandwidth on Render (a map view is typically a few hundred KB to a few MB). Other sites can't use it in their visitors' browsers, and the app limits what any one network address can draw from it: each answer from the tile file is at most 4 MiB (no whole-file downloads), and each address gets at most 1,200 map requests a minute and 1 GB an hour (TR-13.16), so it can't be downloaded in bulk through hamcomms.org. If that grows too large, serve the bucket from a domain whose DNS is at Cloudflare instead (`MAP_TILES_URL`, a custom domain on the bucket and a CORS rule for `https://hamcomms.org`), which takes the traffic off Render.

### 3.3 Email provider

See §5. You need the provider's SMTP host, port, user and password, and the sending domain verified with SPF, DKIM and DMARC.

### 3.4 Render

1. Create a Render account. The free Hobby workspace is enough; the services themselves are paid.
2. Connect Render to the GitHub repository. It can stay private.
3. Choose **New › Blueprint** and pick the repository. Render reads `render.yaml` and proposes two things:
   - a web service, `hamcomms` (Docker, Starter plan);
   - a database, `hamcomms-db` (PostgreSQL 18, Basic-256mb).
4. Before you create them, check two things:
   - **Region:** pick the one nearest your members. The app and the database must be in the same region.
   - **PostgreSQL version:** if Render doesn't offer 18 yet, choose 17. HamComms supports 17 and later.
5. Fill in every value Render asks for:

   | Setting | Value |
   |---|---|
   | `APP_URL` | `https://` and your domain |
   | `SMTP_*` | From the email provider |
   | `S3_*` | The uploads bucket, its token and the endpoint |
   | `BACKUP_S3_*` | The backups bucket, its token and the endpoint |
   | `ERROR_TRACKING_DSN` | Optional. Leave blank for now |

   Render generates `DATABASE_APP_PASSWORD` and `MFA_SECRET_KEY` itself.
6. Create the Blueprint. Render then builds the image, creates the database and starts the app.
   - On its first start, the app creates the `hamcomms_app` database role and applies every migration.
   - If the log says it **could not create the database role**, create it by hand (§3.6).
7. Check the address Render gives the service, e.g. `https://hamcomms-xxxx.onrender.com/api/health`. It should answer `{"status":"ok",…}`.

### 3.5 Custom domain and HTTPS

1. In Render, open the web service: **Settings › Custom Domains › Add**, and enter your domain, e.g. `hamcomms.example.org`.
2. At your DNS provider, add the records Render shows: for the bare domain an `A` record to Render's address (or a `CNAME` where the provider flattens it, as Cloudflare does), and for `www` a `CNAME` to `hamcomms-xxxx.onrender.com`.
   - On Cloudflare DNS, set them to **DNS only** (grey cloud). Render provides the certificate and its own Cloudflare-based edge, and another proxy would change `TRUST_PROXY_HOPS`.
3. Wait for Render to show the domain as verified, with a certificate.
   - Render renews the certificate automatically and redirects HTTP to HTTPS (TR-11.4).
   - The app adds HSTS, which tells browsers to use HTTPS only (NFR-2.1).
4. Make sure `APP_URL` matches the domain. Settle the domain before people add security keys: keys work only on the host name they were added on.

### 3.6 If the app role can't be created automatically

Some hosts don't let the database owner create roles. In that case:

1. Open the database's **Shell** (or `psql` with the external connection string).
2. Run the following, with the same password as the service's `DATABASE_APP_PASSWORD` (Render shows it under **Environment**):

   ```sql
   CREATE ROLE hamcomms_app LOGIN PASSWORD 'the-generated-password';
   ```

3. Redeploy. Migrations then grant the role exactly the privileges it needs.

### 3.7 Updates

Render redeploys automatically when `main` changes on GitHub:

1. It builds the new image.
2. It starts the new version, which applies any new migrations before it starts serving (TR-11.5).
3. It switches traffic over without downtime.

If two instances start at once, they take turns migrating.

---

### 3.8 Setting up Render with a coding agent

Render runs an MCP server for coding agents such as Claude Code ([render.com/agents.md](https://render.com/agents.md)). Connected to it, the agent can do steps 3–7 of §3.4 for you, while you keep everything that involves money, DNS or secrets.

**You do:**
- create the Render account, add the payment method and connect Render to the GitHub repository;
- connect the agent: in Claude Code, `/plugin install render@claude-plugins-official`, or `claude mcp add --transport http render https://mcp.render.com/mcp` and sign in through the browser. Choose the one workspace it may use. Browser sign-in expires and asks you again, which is the point; an API key never expires, so don't use one here;
- the custom domain (Render's dashboard) and DNS (Cloudflare), which the MCP server doesn't offer (§3.5);
- every secret value (`SMTP_PASSWORD`, the R2 keys, `ERROR_TRACKING_DSN`), typed into Render's dashboard. Render warns that values the agent handles can end up in its context;
- testing a restore (§6.3), which needs the service's shell.

**The agent can do, with your approval at each step:**
- create the database and the web service from `render.yaml` (Render's Blueprint tools are early access; it can also create them one by one), built from the repository at `main`. The MCP server can't create services from a prebuilt image;
- set the non-secret environment variables (`APP_URL`, the bucket names and endpoints, `SMTP_HOST`, `SMTP_FROM`). Updating replaces the whole set, so it reads the current values first;
- trigger deploys, and read the logs until migrations and start-up are clean;
- check the result: `/api/health`, a read-only database query confirming the `cube` and `earthdistance` extensions and the `hamcomms_app` role, and the service's metrics.

It can't scale, roll back, delete anything, or change data in the database (its queries are read-only). Use the dashboard for those.

## 4. Self-Hosted with Docker Compose

This is the "lowest cost" option: one Linux server with Docker, e.g. a Hetzner or DigitalOcean server with 2 GB of memory, or a server of your own. The files are in `deploy/`. HTTPS comes either from Caddy in the same stack (§4.1) or from a reverse proxy you already run, such as nginx (§4.2).

1. On the server, clone the repository:

   ```sh
   git clone https://github.com/sbman/HamComms.git
   cd HamComms/deploy
   cp env.example .env
   ```

2. Fill in `.env`:
   - `APP_URL`, the site's public `https://` address;
   - two database passwords (`openssl rand -hex 24` each);
   - email;
   - backups (the R2 backups bucket);
   - `MFA_SECRET_KEY` (`openssl rand -base64 32`);
   - the HTTPS lines, as §4.1 or §4.2 describes.

   Uploads can stay on the server (`STORAGE_DRIVER=local`, in the `data` volume); backups copy them off-site.
3. Start everything:

   ```sh
   docker compose up -d --build
   ```

   The app creates its database role and applies the migrations.
4. Create the first Administrator: `docker compose exec app hamcomms invite-admin you@example.org`. Their Administrator rights start once they set up two-step sign-in on their Profile.
5. **Updates:** `git pull && docker compose up -d --build`.
6. **The server itself:**
   - Keep the operating system updated, for example with unattended security upgrades.
   - Allow only ports 22, 80 and 443 through the firewall.
   - PostgreSQL is not exposed outside Docker. The app's port is published on `127.0.0.1` only, for a proxy on the same server.

### 4.1 HTTPS with Caddy (in the stack)

Keep `COMPOSE_PROFILES=caddy` and set `DOMAIN` in `.env`, and point the domain's DNS `A` (and `AAAA`) records at the server.
- Caddy gets a Let's Encrypt certificate for the domain, renews it, and redirects HTTP to HTTPS.
- Ports 80 and 443 must be free on the server.

### 4.2 HTTPS with a reverse proxy you already run (nginx)

If the server already has nginx (or another proxy) handling HTTPS for other sites, leave Caddy out and point the proxy at the app:

1. In `.env`, delete `COMPOSE_PROFILES=caddy` and `DOMAIN`. Caddy then doesn't start.
2. If port 3000 is taken on the server, set `APP_PORT` to a free one.
3. `TRUST_PROXY_HOPS` stays `1` when nginx is the only proxy. Use `2` if another proxy that adds `X-Forwarded-For` sits in front of nginx (a CDN, or a second proxy). Firewalls doing NAT don't count. Wrong values make every visitor share one sign-in rate limit, or let visitors choose their own address.
4. Add a site to nginx, with your existing certificate:

   ```nginx
   server {
       listen 443 ssl;
       http2 on;
       server_name hamcomms.example.org;
       ssl_certificate     /etc/letsencrypt/live/hamcomms.example.org/fullchain.pem;
       ssl_certificate_key /etc/letsencrypt/live/hamcomms.example.org/privkey.pem;

       # nginx's default of 1 MB would refuse uploads; the app allows UPLOAD_MAX_MB (20).
       client_max_body_size 25m;

       location / {
           proxy_pass http://127.0.0.1:3000;
           proxy_set_header Host              $host;
           proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
       }
   }

   server {
       listen 80;
       server_name hamcomms.example.org;
       return 301 https://$host$request_uri;
   }
   ```

   Then `sudo nginx -t && sudo systemctl reload nginx`.

Things to know:
- **Don't add security or caching headers in nginx.** The app sends its own Content-Security-Policy, HSTS and other security headers, and the right caching for each file. A second CSP added by nginx is enforced as well and can break the page.
- **Use HTTPS, even for a test.** In production, sign-in cookies are marked Secure, so over plain HTTP sign-in appears to do nothing.
- **Outbound access** (for a server in a DMZ): the app needs your SMTP server (port 587 or 465); HTTPS to `api.pwnedpasswords.com` for the breached-password check (skipped if blocked); and HTTPS to R2 or S3 and to error tracking, if you use them. Nothing outside the server needs to reach the app except through nginx.
- **Check it:** `curl -sI https://hamcomms.example.org/ | grep -i content-security` shows one policy, and `curl -s https://hamcomms.example.org/api/health` answers `ok`.

### 4.4 Maps when self-hosting

Either use a bucket as in §3.2a (any private S3-compatible storage; the app passes it through), or keep the map data beside the app: put the PMTiles file and the `fonts/` and `sprites/` folders in one directory, mount it into the container (for example `./maps:/maps:ro` in `deploy/compose.yml`'s `app` service) and set `MAP_TILES_FILE=/maps/planet.pmtiles`. The app then serves the file in pieces (range requests) at `/api/map-data/`, and nothing else from that directory. A regional extract is much smaller than the world: `pnpm maps:dev-tiles` with `MAP_BBOX=west,south,east,north` makes one (it needs Docker).

### 4.3 Resetting a test server

To try an update on a clean slate, `deploy/reset-test-server.sh` rebuilds the image from the current files, deletes the database and uploads volumes, waits for the app to start, and prints a first-Administrator invitation:

```sh
cd ~/HamComms/deploy
./reset-test-server.sh you@example.org     # asks you to type "reset" first; --yes skips that
```

- Put `TEST_ADMIN_EMAIL=you@example.org` in `deploy/.env` to leave out the address.
- **Everything is deleted**: accounts, events, uploaded files and local backups. Never run it on a server with real data.
- A Mailpit container started for testing keeps running.

---

## 5. Email (TR-6.5)

HamComms sends email over SMTP (invitations, password resets, assignment changes, backup failures). Use a transactional email provider; [Hosting.md](Hosting.md) §5 compares them, and the free tier of any of them is enough.

1. Sign up, and add the domain you'll send from, e.g. `example.org`.
2. Add the provider's DNS records in Cloudflare:
   - **SPF:** a `TXT` record on the domain, e.g. `v=spf1 include:<provider> ~all`. Merge it with any existing SPF record; a domain may have only one.
   - **DKIM:** the `CNAME` or `TXT` records the provider gives.
   - **DMARC:** a `TXT` record on `_dmarc`, e.g. `v=DMARC1; p=none; rua=mailto:dmarc@example.org`. After a few weeks of clean reports, tighten it to `p=quarantine`.
3. Wait until the provider shows the domain as verified, then create SMTP credentials.
4. Set the `SMTP_*` settings. `SMTP_FROM` must use the verified domain, e.g. `HamComms <hamcomms@example.org>`.
5. Send a test message: `hamcomms send-test-email you@example.org` (§7). Check that it arrives, isn't marked as spam, and that the message headers show `spf=pass`, `dkim=pass` and `dmarc=pass`.

---

## 6. Backups and Restoring (TR-11.7–11.10)

### 6.1 What is backed up

Once a day, at `BACKUP_SCHEDULE`, the app's job queue backs up to the backup bucket:

| What | Where in the bucket | Kept |
|---|---|---|
| The database (`pg_dump`, custom format) | `db/daily/YYYY-MM-DD.dump` | 30 days |
| The first backup of each month | `db/monthly/YYYY-MM.dump` | 12 months |
| Every uploaded file, copied once | `files/<storage key>` | Always (older dumps may still refer to them) |
| A summary of the last run | `db/latest.json` | — |

Some things are not backed up, because they are rebuilt automatically or are not needed:

- **Role-preview sample data:** `hamcomms migrate` rebuilds it.
- **The job queue** (pending emails and schedules): migrations reinstall it, the app recreates the schedule, and queued jobs can contain one-time links. Emails waiting to be sent when the backup was taken are not restored.

A failed backup is tried twice more, 15 minutes apart. If the last try fails too:

- every active Administrator is emailed;
- the error goes to error tracking, if it's set up.

To run a backup now: `hamcomms backup-now` (§7).

Render's PostgreSQL also keeps its own backups for a few days. HamComms's backups are the ones to rely on: they are off Render and kept longer.

### 6.2 Restoring

Use this after data loss, or to move to a new database.

1. **Stop changes.** Tell members the site is down for maintenance; anything changed during the restore is lost.
   - **Self-hosted:** `docker compose stop app`, then run the commands below as `docker compose run --rm app hamcomms …`.
   - **Render:** run the commands below in the web service's **Shell** tab.
2. **List the backups:** `hamcomms backup-restore list`.
3. **Check what will happen:** `hamcomms backup-restore 2026-12-14`. Use a day (`YYYY-MM-DD`), a month (`YYYY-MM`) or `latest`. It prints the backup and the target database, and changes nothing.
4. **Restore:** run the same command with `--yes`. It:
   1. replaces the database at `MIGRATION_DATABASE_URL` with the backup (`pg_restore --clean`, in one transaction: on any error nothing changes);
   2. copies back any uploaded files the restored data refers to that are missing from storage;
   3. runs the migrations, which re-grant the app role and rebuild the sample data.
5. **Start the app again** and sign in. Check the newest event, a recent change, and a file download.

Everyone stays signed in only if their session is in the backup; otherwise they sign in again. Anything changed after the backup was taken is lost.

### 6.3 Testing a restore

A restore must be tested before go-live, and then at least once a year (TR-11.10). Test against a spare database, never the live one:

1. Create an empty database:
   - **Render:** create a new PostgreSQL instance, and delete it afterwards.
   - **Self-hosted:** `docker compose exec postgres createdb -U hamcomms restore_test`.
2. Run the restore with `MIGRATION_DATABASE_URL` pointing at the spare database, `DATABASE_APP_ROLE` and `DATABASE_APP_PASSWORD` as in production, and storage pointed at a spare bucket or folder:

   ```sh
   hamcomms backup-restore latest --yes
   ```

3. Check the result:
   - the row counts of a few tables match production (`users`, `events`, `assignments`);
   - a restored file can be read.
4. Delete the spare database.
5. Record the date and the result in the table below.

| Date | Backup restored | Result | By |
|---|---|---|---|
| 2026-12-14 | Development database, local Docker image | Database, files and grants restored; app started and served data | Development test (see ImplementationPlan Phase 12 notes) |

---

## 7. Maintenance Commands

The image's `hamcomms` command runs these:

| Command | What it does |
|---|---|
| `hamcomms invite-admin <email>` | Creates an Administrator invitation and prints its link. Use it for the first Administrator |
| `hamcomms send-test-email <email>` | Sends a test email |
| `hamcomms backup-now` | Runs the daily backup now |
| `hamcomms backup-restore list \| latest \| <date> [--yes]` | Lists or restores backups (§6.2) |
| `hamcomms migrate` | Applies migrations (normally done on start) |
| `hamcomms purge-audit` | Removes audit log entries older than the retention period in Settings (TR-4.16). Connects as the owner role (`MIGRATION_DATABASE_URL`), since the app's role can't delete audit entries. Where `MIGRATION_DATABASE_URL` is set, the app also runs it on the 2nd of each month |

Where to run them:

- **Self-hosted:** `docker compose exec app hamcomms <command>`.
- **Render:** the web service's **Shell** tab, then `hamcomms <command>`.

In development the same scripts are `pnpm admin:invite`, `pnpm email:test`, `pnpm backup:now`, `pnpm backup:restore`, `pnpm audit:purge` and `pnpm db:migrate`.

The app's own scheduled jobs, besides backups: nightly notices of events due for removal and accounts due for closing (FR-15.13, FR-15.15), a monthly summary to Administrators on the 1st (FR-15.10), and nightly expiry of ended sessions and used or expired links (FR-15.2). None of them archives, removes or closes anything; Administrators do that from Retention.

---

## 8. Monitoring

### 8.1 Uptime (TR-11.12)

`/api/health` answers 200 with `"status":"ok"` when the app and its database work. It answers 503 when the database is unreachable.

1. Create a free monitor (UptimeRobot, Better Stack or similar): an HTTP(S) check of `https://<domain>/api/health` every 5 minutes, expecting status 200.
2. Send alerts to at least one Administrator's email, ideally two.
3. Test it: pause the Render service briefly (or `docker compose stop app`) and confirm the alert arrives.

### 8.2 Error tracking (TR-11.13)

Unexpected server errors, and crashes in people's browsers, can be sent to Sentry (free tier) or a self-hosted GlitchTip:

1. Create a project (platform: Node.js) and copy its DSN.
2. Set `ERROR_TRACKING_DSN` and redeploy.

What is sent:

- **Sent:** the error, its stack trace, and the request's method and path. Browser errors are relayed through the app, so people's browsers never contact the error-tracking service.
- **Never sent:** names, email addresses, request bodies or cookies.

Every error is also in the app's log whether or not error tracking is set up.

### 8.3 Logs

The app writes JSON logs to standard output (TR-11.11):

- **Render:** shown on the service's **Logs** tab.
- **Self-hosted:** `docker compose logs app`.

Passwords, tokens and session cookies are never logged.

---

### 8.4 Usage and plan limits

**Administration › Usage** shows the database size, file storage (uploads and backups), emails sent this month and record counts, each against a limit set on the **Settings** page; Administrators are emailed once a month when a figure passes the warning level (FR-16.5, FR-16.6). The defaults match the planned services: a 15 GB database disk, 10 GB of R2 storage, and R2's free monthly operations. Enter your email provider's monthly limit there too.

To add Cloudflare's own R2 figures (storage and Class A/B operations this month):

1. In Cloudflare, open **My Profile › API Tokens › Create Token › Create Custom Token**.
2. Give it one permission: **Account › Account Analytics › Read**, for your account only. Nothing else: HamComms never needs to change anything in Cloudflare.
3. On Render's service **Environment** page, add `CLOUDFLARE_ACCOUNT_ID` (the 32-character ID on your account's overview page) and `CLOUDFLARE_ANALYTICS_TOKEN` (the token), then deploy.

CPU, memory and bandwidth stay in Render's dashboard (the service's **Metrics** page): a Render API key can change or delete services, so HamComms holds none (TR-13.11).

---

## 8a. Releasing a New Version

Releases are made from `main` by its owner:

1. Set the new version in the root `package.json` (`"version": "2.1.0"`), merged into `main` with the changes it covers.
2. Tag that commit and push the tag: `git tag v2.1.0 && git push origin v2.1.0`.
3. The **Release** workflow (`.github/workflows/release.yml`) runs CI, checks that the tag matches `package.json`, builds the image for Intel/AMD and ARM, pushes it to `ghcr.io/sbman/hamcomms` (tags `2.1.0`, `2.1` and `2`), and creates a GitHub Release with the self-hosting package (`compose.yml` using that image, `env.example`, the Caddyfile, `render.yaml`, these documents, `LICENSE`) and `SHA256SUMS`.

Render deploys `main` itself (§3.7); the release's image is for self-hosting (§4). Administrators see the running version on **Administration › Settings**.

---

## 9. Go-Live Checklist

Work through this list before telling members the site is open.

**Infrastructure**
- [ ] The site loads at `https://<domain>`. `http://` redirects to HTTPS, and the certificate is valid.
- [ ] `https://<domain>/api/health` answers `"status":"ok"`.
- [ ] `MFA_SECRET_KEY` is set, and the start-up log shows no configuration errors.
- [ ] Two-step sign-in can be set up on a test account (this confirms the key works).

**Email**
- [ ] The test email arrives, not in spam; SPF, DKIM and DMARC all pass.

**Storage and backups**
- [ ] A file uploaded to an event's documentation downloads again.
- [ ] Uploads are in the R2 uploads bucket and not publicly readable.
- [ ] `hamcomms backup-now` succeeds, and `db/daily/…` appears in the backup bucket.
- [ ] A restore has been tested (§6.3) and recorded.

**Monitoring**
- [ ] The uptime monitor is running and its alert reached an Administrator.
- [ ] Error tracking receives a test error (optional).

**Organization**
- [ ] The first Administrator has been invited (`hamcomms invite-admin`), has signed in and has set up two-step sign-in.
- [ ] Settings are filled in: organization name, logo, default time zone, T-shirt sizes, invitation limits, retention periods.
- [ ] The terms of use and privacy policy have been reviewed by someone qualified, filled in (who runs the site, a privacy contact, the service providers, the minimum age) and published (Administration › Terms of use, › Privacy policy).
- [ ] The Event Administrator agreement has been reviewed (Administration › Agreement).
- [ ] Event types and gear categories have been checked.
- [ ] A second Administrator is invited, so the organization never depends on one person.
- [ ] The Cloudflare, Render, email-provider and GitHub logins are shared with a second trusted person.
- [ ] Administrators have read the [Administrator Guide](AdministratorGuide.md).
