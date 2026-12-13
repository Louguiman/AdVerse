# ADVERSE Publisher Runtime

Public-facing Next.js runtime for ADVERSE-managed digital assets.

## What it does
- Resolves incoming hostname via control-center API: `GET /api/v1/public/site/resolve?host=...`
- Renders only **verified domain + active publication** snapshots
- Serves home + slug pages, `robots.txt`, `sitemap.xml`
- No direct DB access, no control-center imports/secrets

## Run
```bash
cp ../../.env.example ../../.env # set ADVERSE_API_BASE_URL
pnpm --filter @adverse/publisher build
pnpm --filter @adverse/publisher start
```

## Env
- `ADVERSE_API_BASE_URL` — control-plane API base including `/api/v1` (default: `http://127.0.0.1:3000/api/v1`)
- `PORT` — listen port for `next start` (default in `dev`/`start` scripts: `3001`)

## Deployment notes
- Build once (`next build`), then run `next start`; the runtime is read-only and must not import control-center modules or hold DB credentials.
- Front the service with the CDN/WAF and terminate TLS at the edge; forward the original host via `Host`/`x-forwarded-host`.
- Pages use ISR (`revalidate = 60`); publish/rollback changes become visible within the revalidation window or on next request after cache expiry.
- Unverified/unknown hosts resolve to a 404 and `robots.txt` disallows crawling.
- Point `ADVERSE_API_BASE_URL` at the public control-plane endpoint; the resolver enforces verified-domain + active-publication filtering.

## Test
```bash
pnpm --filter @adverse/publisher build
pnpm --filter @adverse/publisher test:e2e
```
The e2e boots `next start` against a mock resolver API and asserts home/slug rendering, `robots.txt`, and unknown-host 404 behavior.
