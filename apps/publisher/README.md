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
pnpm --filter @adverse/publisher dev
```

## Env
- `ADVERSE_API_BASE_URL` (default: `http://127.0.0.1:3000/api/v1`)
