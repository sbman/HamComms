# HamComms — Hosting Options and Costs

**Version:** 0.2 (Draft)
**Date:** 2026-12-18
**Related:** [TechnicalRequirements.md](TechnicalRequirements.md) §12

> **Prices are approximate, in US dollars per month unless noted, and were checked in late 2026.** Cloud prices change often (several providers raised prices during 2026). Confirm on each provider's pricing page before committing.

---

## 1. What HamComms Needs

HamComms is one public hub for many groups. It is sized for at least 5,000 members, 1,000 upcoming events and 250 people using it at once (NFR-3.2), busiest in the weeks around big events. The full stack needs:

| Component | Minimum | Recommended |
|---|---|---|
| Application (Node.js) | 512 MB RAM | 1 GB RAM |
| PostgreSQL | 256 MB RAM, 1 GB storage | 1 GB RAM, 10 GB storage |
| Combined, on one server | 2 GB RAM, 1 vCPU | **2–4 GB RAM, 2 vCPU, 40+ GB disk** |
| Outbound email | ~5,000–20,000 emails per month at hub scale | |
| File storage | A few GB to tens of GB (maps, PDFs, report photos) | |

**Watching the limits:** HamComms' **Administration › Usage** page shows the database, file storage and emails against the plans' limits (and R2 operations, with a read-only Cloudflare token), and emails Administrators before a limit is reached. On fixed-price plans the database disk and R2 storage are the limits that matter.

**Measured (Phase 21 load check, `pnpm test:load`):** with 5,000 members, 1,000 events, 8,000 stations and 15,000 requests on a development machine, every event search answered in under 60 ms, and the assignment screen listing all 5,000 members in under 100 ms. One app process handled about 60 searches a second. People send a request every several seconds, so 250 active users need a fraction of that.

Every option below handles this load. The real choice is between **lowest cost** and **least maintenance**.

---

## 2. Hosting Approaches

| Approach | What you manage | Typical cost | Good for |
|---|---|---|---|
| **A. Single VPS, self-managed** | Operating system updates, Docker, backups | $5–15 | Lowest cost, when a volunteer is comfortable with basic Linux administration |
| **B. VPS + managed database** | Operating system updates and Docker; the provider handles the database and its backups | $20–30 | Safer data, still fairly cheap |
| **C. Platform-as-a-service (PaaS)** | Nothing at the server level; you deploy the app and set environment variables | $10–50 | Least maintenance, when no one wants to look after a server |

---

## 3. Provider Comparison

### 3.1 Virtual private servers (Approach A)
One server runs the Docker Compose stack: application, PostgreSQL and Caddy (TR-11.2).

| Provider | Suitable plan (≈2 GB RAM) | Approx. cost | Notes |
|---|---|---|---|
| **Hetzner Cloud** | CX23 (2 vCPU, 4 GB) | ~€6 (~$6–7) incl. IPv4 | Best value for money. Prices rose sharply in 2026, and the cheapest CX plans have sometimes been unavailable to order. US data centers (Virginia, Oregon) cost more than European ones and offer fewer plans. |
| **DigitalOcean** | Basic Droplet, 2 GB | ~$12 | Very good documentation and a simple interface. Droplets start at $4 (512 MB), which is too small for this stack. Automated weekly backups add 20%. |
| **Akamai (Linode)** | Shared, 2 GB | ~$12 | Similar to DigitalOcean. |
| **Vultr** | Regular Cloud Compute, 2 GB | ~$10–12 | Similar to DigitalOcean, with many US locations. |
| **AWS Lightsail** | 2 GB bundle | ~$12 | A simplified AWS offering at fixed prices. New accounts get three months free on some plans. Useful if the group already uses AWS. |
| **Oracle Cloud** | "Always Free" ARM instance (up to 4 cores, 24 GB) | $0 | Free and powerful, but account sign-up and capacity can be unreliable, and idle free instances may be reclaimed. Not recommended as the only home for production data. |

### 3.2 Managed PostgreSQL add-on (Approach B)
Used alongside a VPS (or a PaaS) instead of running PostgreSQL yourself.

| Provider | Entry plan | Approx. cost | Notes |
|---|---|---|---|
| **DigitalOcean Managed PostgreSQL** | 1 GB RAM | ~$15 | Daily backups and point-in-time recovery included. |
| **AWS Lightsail Managed Database** | 1 GB RAM, 40 GB SSD | ~$15 | High-availability plans cost double. |
| **Akamai (Linode) Managed Databases** | 1 GB | ~$15 | |

**Example Approach B total:** DigitalOcean 1 GB Droplet (~$6) + Managed PostgreSQL (~$15) ≈ **$21/month**.

### 3.3 Platform-as-a-service (Approach C)
You push the code or Docker image; the platform runs it, provides HTTPS, and offers a managed PostgreSQL database.

| Provider | Application | PostgreSQL | Approx. total | Notes |
|---|---|---|---|---|
| **Render** | Starter web service, $7 | Basic-256mb, $6, to start (Basic-1gb, $19, as it grows) | **~$13–26** | Simple and predictable. Render changed its plans in April 2026; the Hobby workspace is free, and Pro adds $25/month (not needed for this project). Free tiers sleep when idle and free databases expire after 30 days, so they are not suitable for production. |
| **Railway** | Usage-based | Usage-based | **~$5–15** | The Hobby plan is $5/month and includes $5 of usage. A small app plus database usually costs a few dollars beyond that. Costs are less predictable because billing is based on usage. |
| **DigitalOcean App Platform** | ~$5–12 | Managed PostgreSQL, ~$15 | **~$20–27** | Good if you want to stay within DigitalOcean. |
| **Fly.io** | ~$3–6 (shared CPU, 512 MB–1 GB) | Managed Postgres from ~$38 | **~$42+** | Strong platform, but its managed PostgreSQL is expensive at this scale. |
| **Heroku** | Basic dyno, ~$7 | Essential-0, ~$5 | **~$12–15** | Long-established, but has a small free allowance and limited small-plan resources. Check current plan limits. |

---

## 4. Other Recurring Costs

| Item | Approx. cost | Notes |
|---|---|---|
| Domain name (e.g. `hamcomms-yourclub.org`) | $10–20 per **year** | Any registrar (Cloudflare, Porkbun, Namecheap). Required for HTTPS and for reliable email delivery. |
| Off-site backup storage (TR-11.8) | $0–1 | Backblaze B2 or Cloudflare R2. A few GB of backups costs pennies, and Cloudflare R2 includes 10 GB free. |
| Map data (TR-13.13) | ~$2 | The world map file (about 140 GB) in a private Cloudflare R2 bucket, passed through by the app, so map views also use the web service's bandwidth. Optional: without it, maps are off. A self-hosted server can keep a regional extract on its own disk instead. |
| Uptime monitoring (TR-11.12) | $0 | Free tiers from UptimeRobot, Better Stack, or Healthchecks.io. |
| Error tracking (TR-11.13) | $0 | Sentry free tier, or self-hosted GlitchTip. |
| HTTPS certificates | $0 | Let's Encrypt, automatic through Caddy or the PaaS. |

---

## 5. Email Delivery

HamComms sends invitations, password resets and notifications by SMTP (TR-6.1). Sending directly from a VPS is unreliable (mail is often blocked or marked as spam), so use a transactional email service:

| Service | Free allowance | Paid entry | Notes |
|---|---|---|---|
| **Brevo** | ~300 emails/day | ~$9+ | Free tier is enough for HamComms. |
| **Resend** | ~3,000 emails/month (100/day) | ~$20 | Developer-friendly. |
| **Amazon SES** | — | ~$0.10 per 1,000 emails | Cheapest at volume. New accounts require a sandbox exit request. |
| **Mailgun / SendGrid / Postmark** | Limited or trial | ~$15+ | Established alternatives. |

Small deployments fit in a free tier. At hub scale (thousands of members, invitations, staffing changes and notices), expect to outgrow ~300 emails a day around busy events: budget **$0–20 per month**, or use Amazon SES for a few cents per thousand. Free-tier allowances change often; confirm before choosing.

---

## 5a. Free Outside Services

HamComms uses two free services from the server. Neither needs a key, and browsers never contact them.

- **Nominatim** (OpenStreetMap place lookup, `GEOCODER_URL`): its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows at most one request a second, with an identifying User-Agent, no autocomplete and attribution. HamComms keeps to this for the whole app, caches results for 90 days and shows the attribution. If lookups ever exceed what the public service allows, run your own Nominatim or use a commercial provider with a compatible API.
- **callook.info** (live U.S. licence check, `LICENCE_LOOKUP_URL`): a volunteer-run service with no published limits. HamComms makes one lookup per request to join (and per callsign change). When callook.info is unavailable, requests go to vouching or Administrator review.

When either is down, slow or answers with nonsense, HamComms carries on without it (NFR-3.7).

---

## 6. Recommendations

| Situation | Recommendation | Approx. monthly cost |
|---|---|---|
| **Lowest cost**, with a volunteer comfortable with Linux | **Hetzner CX23** (or DigitalOcean/Vultr 2 GB) running Docker Compose, nightly `pg_dump` to Backblaze B2 or Cloudflare R2 | **$6–13** |
| **Least maintenance** (recommended, and planned for hamcomms.org) | **Render**: Starter web service + Basic PostgreSQL, Cloudflare R2 for uploads and backups | **~$13–26** |
| **Balance** of control and safe data | **DigitalOcean**: Droplet + Managed PostgreSQL | **~$21** |

Add roughly **$1–2/month** for the domain name (paid yearly), with free tiers covering email, monitoring and off-site backups.

### Why "least maintenance" is the default recommendation
For a volunteer group, the main risk is not the monthly bill. It is the server being neglected when the volunteer who set it up moves on. A PaaS removes operating system patching, certificate management and database backups from the to-do list, at an extra cost of about $10/month. Because HamComms is packaged as a standard Docker image configured through environment variables (TR-11.1, TR-11.3), it can move between any of these options later without code changes.

---

## 7. Sources (checked late 2026)

- Hetzner: [price adjustment notice](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/), [CX23 benchmarks](https://www.vpsbenchmarks.com/hosters/hetzner/plans/cx23), [Hetzner 2026 price changes](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/)
- DigitalOcean: [pricing](https://digitalocean.com/pricing), [Droplet pricing](https://www.digitalocean.com/pricing/droplets), [managed database pricing](https://www.digitalocean.com/pricing/managed-databases)
- Render: [pricing](https://render.com/pricing), [compute plan update](https://render.com/docs/compute-plans-update)
- Fly.io / Railway: [Fly.io pricing comparison](https://fly.io/learn/paas-pricing-compared/), [Railway vs Render vs Fly.io (2026)](https://tech-insider.org/render-vs-railway-vs-fly-io-2026/)
- AWS Lightsail: [pricing](https://aws.amazon.com/lightsail/pricing), [billing FAQ](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html)
- Linode, Vultr, Heroku, Oracle Cloud, email and storage figures are approximate list prices from provider pricing pages and should be confirmed directly.
