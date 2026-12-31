# Shared Soundz Musical Consult

**Tagline:** *Enriching lives with soundz*

An integrated full-stack platform for **Online Music Education (Piano & Violin)**, **Musical Instruments E-commerce**, **Music Educator Recruitment**, and an **Administrator Control Room** — built with **Bun**, **ElysiaJS (`1.4.x`)**, **React 19**, **Tailwind CSS v4**, and **Drizzle ORM + SQLite (`bun:sqlite`)**.

## Architecture

Inspired by Beacon's clean Bun monorepo architecture and `fframes.studio`'s sculptural editorial landing page:

- `packages/core` — Pure domain logic, currency formatting (NGN ₦ / USD $), shipping zones, payment reference generation, and the strictly grounded AI assistant engine.
- `packages/db` — Drizzle ORM + `bun:sqlite` schema, WAL-mode client, and idempotent database seeder.
- `apps/server` — ElysiaJS REST + OpenAPI (`/openapi`) server handling Argon2id session authentication, Bachs checkout initialization/verification and HMAC-signed webhooks (`/api/payments/webhooks/bachs`), multipart CV & product image uploads, automated email logging/SMTP delivery, SQLite backup downloads, and same-origin production SPA serving.
- `apps/web` — React 19 + Vite + Tailwind CSS v4 + TanStack Query frontend featuring:
  - `fframes.studio`-inspired landing page with crosshair-framed hero, interactive Web Audio acoustic sculpture & transport scrubber, dark obsidian 4-pillar showcase, quick-start console, and oversized editorial footer.
  - Complete public flows: Home, About Us, Online Music Academy, Multi-step Student Registration & Payment, Music Store & Cart Checkout, Careers / Teacher Application with CV Upload, Contact & FAQs, Login / My Account, and Floating WhatsApp + Grounded AI Assistant.
  - Beacon-inspired Administrator Dashboard (`/admin`) for independent, code-free management.

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Copy environment template (optional — works out of the box with built-in sandbox checkout & local email logging)
cp .env.example .env

# 3. Start both Elysia API (port 3001) and React Vite dev server (port 5173)
bun run dev
```

Visit **http://localhost:5173** (API OpenAPI docs at **http://localhost:3001/openapi**).

## Verification Commands

```bash
bun run typecheck   # Full monorepo TypeScript check
bun run test        # Elysia API integration test suite
bun run build       # Production React bundle + server TypeScript build
```

## Hosting on Cloudflare (recommended, free plan)

Cloudflare serves the pages, and one Durable Object runs the API with its own built-in SQLite database, so no separate database service is needed. `wrangler.jsonc` holds the settings.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com), open **Workers & Pages**, choose **Create**, and import this repository. Keep the project name `shared-soundz`, set the build command to `bun run test`, and keep `npx wrangler deploy` as the deploy command.
2. In the Worker's **Settings, Variables and Secrets**, add these as **Secret**: `APP_URL`, `ADMIN_PASSWORD` (at least 12 characters), `BACHS_API_KEY`, `BACHS_WEBHOOK_SECRET`, `BREVO_API_KEY`, `SMTP_FROM` (a sender confirmed in Brevo) and `ADMIN_NOTIFICATION_EMAIL`. Deploy the change.
3. In **Settings, Domains & Routes**, add the domain. Set `APP_URL` to it, change `siteUrl` in `apps/web/vite.config.ts` (used in link previews), and register `${APP_URL}/api/payments/webhooks/bachs` with Bachs.

**Never delete the Worker, and never remove the `migrations` entry or the `Site` class: they hold the live database.** Download a backup from the admin dashboard regularly. On Cloudflare it is an `.sql` file, which `sqlite3 restored.db < backup.sql` turns back into a database. Uploaded files are not part of it.

Cloudflare does not let a running server generate code, so `apps/server/src/cloudflare/build.ts` compiles every route first. It stops the deploy if a route cannot be compiled.

To run it locally in Cloudflare's own engine, use `npx wrangler dev`.

### Test site

Pushes to any branch except `main` update one test site at `https://staging-shared-soundz.<your subdomain>.workers.dev`. Cloudflare gives it its own database and none of the live settings or keys. It fills itself with sample people, bookings and orders, and shows a "Test site" strip on every page.

1. In the Worker's **Settings**, under **Builds**, open **Previews Base**. Turn on builds for preview branches and set the preview command to `npx wrangler preview --name staging --var TEST_PASSWORD:<at least 12 letters and digits>`. This repository is public, so keep that password out of it. Saving the command does not start a build: push, or retry the latest one. **Previews Base** only shapes previews made after the change; a branch that already has one keeps its own command, found by choosing that branch at the top of the page.
2. If the address differs from `APP_URL` under `previews` in `wrangler.jsonc`, change it there.
3. Optional: to test real checkout pages and withdrawals with pretend money, add a `sk_sandbox_` key as the preview secret `BACHS_API_KEY`, and `BACHS_WEBHOOK_SECRET` from a sandbox webhook. A live key turns the test site features off.

Every account below uses `TEST_PASSWORD`:

| Email | What it shows |
| - | - |
| `admin@sharedsoundz.com` | The school |
| `teacher@example.com`, `teacher2@example.com` | Teachers with students and pay to withdraw |
| `teacher3@example.com` | A teacher waiting for approval |
| `parent@example.com` | Halfway through a course |
| `student@example.com` | A lesson to confirm |
| `waiting@example.com` | Paid, and the school must find a teacher |
| `unpaid@example.com` | Booked but not paid |
| `finished@example.com` | A finished term |
| `new@example.com` | Nothing booked yet |

To start again with fresh data, run `npx wrangler preview delete --name staging`, then push or retry the build.

## Free hosting on Render

Render's free server runs the Docker image, and [Turso](https://turso.tech) (SQLite hosted as a service) keeps the records and uploads, because Render's free disk is wiped on every restart.

1. Create a database at [turso.tech](https://turso.tech). Copy its URL (`libsql://...`) and create a token for it.
2. At [render.com](https://render.com) choose **New, Blueprint** and pick this repository. `render.yaml` holds the settings; Render asks for the values. Use the domain, or the `onrender.com` address at first, as `APP_URL`.
3. In the service's **Settings, Custom Domains**, add the domain, then add the DNS records Render shows wherever the domain was bought. Update `APP_URL`, and set the Bachs webhook to `${APP_URL}/api/payments/webhooks/bachs`.

Limits of the free server: it sleeps after 15 minutes without visitors, and the next visit then waits up to a minute. It also blocks email ports 25, 465 and 587, so the email provider must accept port 2525.

## Production Deployment on Vercel

Vercel keeps no files between requests, so a local SQLite file would lose bookings. On Vercel the site uses [Turso](https://turso.tech), which is SQLite hosted as a service. Uploaded CVs and product photos are stored there too. Local development still uses a plain file.

1. Import this repository at [vercel.com/new](https://vercel.com/new). `vercel.json` already holds the build settings; leave the root directory as it is. Online shops need Vercel's Pro plan, because the free Hobby plan is for non-commercial use.
2. Open the project's **Storage** tab, add **Turso** and connect it to the project. This should set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; if the names differ, add these two by hand under **Settings, Environment Variables**.
3. Add `APP_URL`, `ADMIN_PASSWORD`, `BACHS_API_KEY`, `BACHS_WEBHOOK_SECRET`, the `SMTP_*` values and `ADMIN_NOTIFICATION_EMAIL`.
4. Redeploy. Each deployment creates or updates the database tables, and stops with a `[config]` message if the database is missing.

Give preview deployments their own Turso database, or leave Turso connected to Production only. Otherwise a preview changes live data. Uploads are limited to 4 MB because Vercel refuses larger requests.

`bun run vercel-build` runs `apps/server/src/vercel/build.ts`, which writes the site and one bundled Bun function to `.vercel/output`.

## Production Deployment with Docker

```bash
docker build -t shared-soundz .
docker run -p 127.0.0.1:3001:3001 \
  -v shared_soundz_data:/app/data \
  -v shared_soundz_uploads:/app/uploads \
  --env-file .env \
  shared-soundz
```

The port is only open to the same machine, so put a reverse proxy with HTTPS (Caddy or Nginx) in front and set `TRUST_PROXY=true`.

Before going live, set `APP_URL`, `ADMIN_PASSWORD`, `BACHS_API_KEY` (an `sk_live_` key), `BACHS_WEBHOOK_SECRET` and the `SMTP_*` values in `.env`. The server prints a `[config]` warning at startup for most of these when they are missing.

**Where to host:** any host with a persistent disk (a VPS, or Fly.io or Railway with a volume), keeping the two volumes above and running one instance. Hosts that erase the disk, such as Cloud Run and Render's free plan, need `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` instead; the server refuses to start there without them. For a throwaway demo, set `ALLOW_EPHEMERAL_DATA=true` (and `ALLOW_SANDBOX_PAYMENTS=true` for test checkout).

See [ADMIN_GUIDE.md](./ADMIN_GUIDE.md) for administrator login credentials and operating instructions, and [COST_BREAKDOWN.md](./COST_BREAKDOWN.md) for the Section 14 budget and recurring cost breakdown.
