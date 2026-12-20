# Statusly

Uptime and latency monitor for HTTP APIs: scheduled checks, uptime percentages, response-time charts and incident history. An independent portfolio project: a small, working demo, not a commercial product.

**Live demo:** not published yet. After deployment it will be at https://nastiano.github.io/statusly-api-monitor/ (GitHub Pages).

## Purpose

Shows a monitoring product end to end: validated input, safe server-side checks, derived statistics (uptime, percentiles, incidents) and an accessible dashboard.

## Key features

- Up to 8 monitors per visitor: name, https URL, method (GET/HEAD), expected status, timeout (1–10 s) and interval (5/15/30/60 min).
- Dashboard with overall status, uptime, p95 latency, incident count, a strip of the last 40 checks per monitor and range selector (1 h / 24 h / 7 days).
- Monitor page: uptime, median, p95, average and slowest latency, a response-time chart (failed checks marked), latest checks table and incidents.
- Incidents are derived from data: **2 consecutive failed checks open one; the next successful check closes it.** One failed check shows as "Failed check", not as an outage.
- Check now, pause/resume, edit, delete (with confirmation), reset demo.
- Light, dark and system theme; English and Spanish; keyboard accessible; status is always icon + word, never colour alone.
- Loading, empty, error and limit states. Checks older than 7 days are discarded.

## Two modes

The app picks a mode from its environment.

| | Local mode (default) | Live mode (Supabase) |
| --- | --- | --- |
| Needs | nothing | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| Who checks | this browser, while the tab is open | an Edge Function run by pg_cron |
| Works when the tab is closed | no | yes |
| Limits | only APIs that send CORS headers can be read; a blocked request is reported as "could not reach it from this browser" because the browser cannot tell CORS from an outage | none of that |
| Data | `localStorage` of this browser | Postgres with row-level security, anonymous sign-in |

Both modes make **real requests**. The demo monitors start with an empty history; nothing is pre-filled.

## Architecture

```
React (Vite, HashRouter, TanStack Query)
  └─ Repository interface
       ├─ LocalRepository      browser fetch + localStorage
       └─ SupabaseRepository   supabase-js (anonymous auth, RLS) + Edge Function "check-monitors"

supabase/
  migrations/   tables statusly_monitors, statusly_checks, seed RPC, RLS, column grants, 8-monitor limit trigger
  functions/
    _shared/rules.ts      URL/host validation (also used by the UI), public-address test
    _shared/checker.ts    timed request, DNS resolve + public-address check, due-time logic
    check-monitors/       cron mode (secret header) and "Check now" mode (user JWT, 30 s rate limit)
  cron.example.sql        pg_cron + pg_net schedule with placeholders
  test/                   RLS tests run on a local PostgreSQL
```

Security choices in the checker: https only, port 443 only, no credentials in the URL, public DNS names only (no IP literals, no internal suffixes), the resolved address must be public, redirects are not followed, and clients cannot write check rows or change a monitor's owner.

## Installation

```bash
npm install
npm run dev          # local mode, no configuration needed
```

### Live mode (optional)

1. Create a Supabase project and apply `supabase/migrations/20261220010000_statusly.sql` (SQL editor or `supabase db push`). Enable anonymous sign-ins.
2. Deploy the function: `supabase functions deploy check-monitors`.
3. Set secrets: `supabase secrets set CRON_SECRET=<random string of 16+ characters> ALLOWED_ORIGINS=https://nastiano.github.io`.
4. Schedule it with `supabase/cron.example.sql`, replacing the placeholders with your project reference and the same secret. Never commit real values.
5. Copy `.env.example` to `.env` and fill the project URL and the **publishable** key. The service-role / secret key is never used by the frontend and must never be committed.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | development server |
| `npm run build` | type-check and production build |
| `npm run lint` | oxlint |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest: rules, checker, statistics, handler, repository, UI components |
| `npm run test:e2e` | Playwright, desktop and phone, network mocked |
| `npm run test:db` | RLS tests on a local PostgreSQL 16 |

## Tests

Run on 2026-12-19: lint, type-check and build clean; 71 unit/component tests; 8 Playwright tests (desktop and phone); RLS tests against a local PostgreSQL 16. The Edge Function code was also type-checked under Deno.

## Screenshots

![Dashboard](docs/screenshot.webp)

![Monitor page on a phone](docs/screenshot-phone.webp)

The screenshots come from the Playwright run. Outgoing checks were answered by the test's mocked network (the build environment has no internet) and the 24-hour history was written into the browser storage by the test, so **the numbers shown are a synthetic fixture, not measurements of the real services.**

## Deployment

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages. For live mode, set the repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Settings → Secrets and variables → Actions → Variables). Without them the site runs in local mode.

## Limitations

- The Supabase migration, the Edge Function and the pg_cron schedule have **not been run against a live Supabase project**; only the RLS tests (local PostgreSQL) and the function logic (unit tests, Deno type-check) were verified.
- A DNS-rebinding window exists between the checker's DNS lookup and the request, because Deno's `fetch` does not let the caller pin the address.
- Local mode only sees CORS-enabled APIs and stops when the tab closes.
- Checks run at most every 5 minutes; this is a demo, not an SLA tool.

## Licence

MIT (see `LICENSE`). Third-party packages: `THIRD_PARTY_NOTICES.md`.
