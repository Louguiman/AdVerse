# ADVERSE Publisher Runtime

Public-facing Next.js runtime for ADVERSE-managed digital assets.

## What it does
- Resolves incoming hostname via control-center API: `GET /api/v1/public/site/resolve?host=...`
- Renders only **verified domain + active publication** snapshots
- Serves home + slug pages, `robots.txt`, `sitemap.xml`
- Renders config-driven blocks for `blog`, `magazine`, `directory`, `tool`, `portal`, `marketplace`, and `knowledge-base` templates from the published snapshot (theme tokens, capabilities, block order, media, content items); untrusted block HTML is escaped as text
- Resolves canonical URLs, robots directives, OpenGraph/Twitter metadata, and schema.org JSON-LD from snapshot `seoRecords`/`seoConfig`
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
- CDN: cache resolver responses (`public, max-age=60, s-maxage=300, stale-while-revalidate=600`), ISR HTML for 60s, and immutable static assets (`/_next/static/*`, `max-age=31536000, immutable`); forward `Host`/`x-forwarded-host` and never cache the resolver by URL alone without the host key.
- Core Web Vitals budget: LCP < 2.5s, INP < 200ms, CLS < 0.1. Keep server-rendered semantic HTML with system fonts (no font downloads or third-party render-blocking JS), lazy-decoded media with intrinsic dimensions, gzip/brotli compression, and consent-managed ad placeholders with no automatic ad loading.

## Test
```bash
pnpm --filter @adverse/publisher build
pnpm --filter @adverse/publisher test:e2e
```
The e2e boots `next start` against a mock resolver API and asserts home/slug rendering, all seven template block layouts, theme tokens/locale, canonical/JSON-LD/robots/sitemap behavior, HTML escaping, static cache/security headers, and unknown-host 404 behavior.
