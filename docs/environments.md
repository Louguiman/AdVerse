# Environment Topology

## Environments

| Environment | Purpose | Data | Exposure |
|---|---|---|---|
| Local | Development and integration tests | Docker Compose Postgres/Redis | Loopback only |
| Staging | Release candidate, migration, provider and restore drills | Isolated managed or dedicated Postgres/Redis/object storage | Cloudflare-protected staging hostnames, access restricted |
| Production | Customer traffic | HA Postgres with PITR, managed Redis, versioned object storage | Cloudflare DNS/WAF/CDN/TLS, private service network |

Every environment uses separate credentials, databases, buckets, JWT secrets, and webhook secrets. Never promote a staging secret to production.

## Service Topology

- `api`: stateless NestJS HTTP service behind a load balancer. Scale horizontally on CPU and request latency.
- `worker`: BullMQ consumer plus outbox dispatcher and scheduled sweeps. Scale by queue depth; keep one reconciler leader or use idempotent competing consumers. Exposes Prometheus outbox/dead-letter metrics on `WORKER_METRICS_PORT` (default `9464`).
- `publisher-runtime`: public rendering runtime, deployed independently from the control center.
- `control-center`: internal Next.js console, restricted by access policy and Cloudflare.
- `mcp-server`: stdio or internal transport process using the same workspace-scoped credentials as the SDK.
- Postgres: system of record, RLS forced, least-privilege application role, connection pooling.
- Redis: BullMQ scheduling and ephemeral coordination, persistence enabled where the deployment requires retry durability.
- Object storage: versioned, encrypted, private bucket for exports and published assets.

## Environment Matrix

| Variable group | Local | Staging | Production |
|---|---|---|---|
| `DATABASE_URL` | Compose Postgres | Dedicated staging database | HA Postgres with PITR |
| `REDIS_URL` | Compose Redis | Managed staging Redis | Managed HA Redis |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | Dev values | Secret manager | Secret manager, rotated |
| `STORAGE_*` | Optional local/MinIO | Staging bucket | Versioned production bucket |
| `AGENTS_ENABLED` / `AGENT_REGISTRY_ENABLED` | Explicit opt-in | Enabled for rehearsal | Enabled only after approval |
| `OPENROUTER_API_KEY` and other AI keys | Optional mock | Staging provider key | Production provider key with budget cap |
| `SERPAPI_API_KEY` | Optional mock | Staging key | Production key with quota cap |
| `ADVERSE_API_BASE_URL` | `http://127.0.0.1:3000/api/v1` | Staging API URL | Production API URL |
| `WEBHOOK_ALLOW_PRIVATE_URLS` | May be `true` for local tests | `false` | `false` |
| `LOG_LEVEL` | `debug` | `info` | `info` or `warn` |
| `NODE_ENV` | `development` | `production` | `production` |

Use `.env.example` as the key catalogue. Add new required variables to API validation before deployment.

## Secret References

`secretRef` values are resolved by `@adverse/secrets` and never logged or returned in API responses:
- `env:UPPER_SNAKE_CASE` reads a trimmed environment variable.
- `file:/absolute/path` reads a trimmed file mounted by the secret manager or Kubernetes secret volume; relative paths and `..` segments are rejected.
- Additional schemes can be registered through `createSecretResolver({ providers })` when an external secret manager adapter is configured.

Unsupported schemes, missing values, and traversal attempts resolve to `null` so webhook signature verification fails closed.

## Deployment Gates

1. Migrations run against a restored staging copy and pass `migration:show`.
2. Typecheck, worker specs, API integration, publisher e2e, and Control Center build pass.
3. `infrastructure/scripts/dr-restore-drill.sh` passes against staging.
4. Rollout starts with one instance or a small worker canary.
5. Health, error rate, latency, outbox lag, and webhook success rate stay within SLO before full traffic.

## Autoscaling

- API: minimum two replicas in production; scale on CPU above 65% or p95 latency above 400 ms.
- Worker: scale by oldest outbox age and queue depth; cap concurrency per instance based on database pool size.
- Publisher: scale on request concurrency; keep the control center on a separate deployment.
- Database connections: size total pools so all API and worker replicas remain below the Postgres connection limit.
- Baseline manifests: `infrastructure/deploy/k8s/` (API/worker Deployments, Service/HPA, migration Job). Publisher-runtime/control-center deploy manifests deferred until production HTTP entrypoints are defined.
- Monitoring manifests: `infrastructure/monitoring/alerts.yaml` and `servicemonitors.yaml`; apply after the Prometheus Operator CRDs are installed.

## Cloudflare / Edge Baseline

- Terraform baseline: `infrastructure/terraform/` (DNS records, TLS/HTTPS hardening, managed WAF, auth rate-limit baseline in simulate mode).
- Real DNS/SSL cutover is a manual change-controlled apply with reviewed origin values and certificate validation.
- Managed Postgres/Redis/object storage selections are tracked as environment variables/outputs until the cloud provider module is fixed.

## Tracing

- Tracing export is disabled by default (`OTEL_TRACES_EXPORTER=none`).
- Set `OTEL_TRACES_EXPORTER=otlp` plus `OTEL_EXPORTER_OTLP_ENDPOINT` (base URL, posts to `/v1/traces`) or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` (full URL) to emit OTLP/JSON HTTP spans to a collector; `OTEL_SERVICE_NAME` defaults to `adverse-api`.
- Spans use the `traceparent`/`x-trace-id` correlation and normalized routes (`normalizeRequestPath`); request headers, query strings, and secrets are never exported. Collector delivery failures are swallowed to avoid failing user requests.
- Real collector/Jaeger/Tempo backend verification remains environment-dependent.

## Secrets and Access

- Store secrets in the deployment secret manager, not in images or repository files.
- Use workload identity or short-lived credentials for cloud services where available.
- Provision the least-privilege DB role suite with `infrastructure/scripts/provision-db-roles.sh` (`ROLE_SET=all`): `adverse_migrator` (DDL/schema creation), `adverse_app` (CRUD/sequences/functions), `adverse_worker` (CRUD/sequences/functions), `adverse_readonly` (SELECT only), and `adverse_publisher_resolver` (resolver function `EXECUTE` only, no table grants). All roles are `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`; `ROLE_SET=app` provisions only `adverse_app`.
- Set `*_ROLE_PASSWORD` from the secret manager when roles need password login, or provision login credentials outside this script; passwords are passed via stdin with dollar quoting and never appear in argv.
- Verify DB role/RLS before deploy: `infrastructure/scripts/verify-db-security.sh` (set `STRICT_ROLE=true ROLE_SET=all APP_ROLE=adverse_app` in staging/production).
- Set `RATE_LIMIT_BACKEND=redis` for multi-replica deployments; the default is in-memory for local/dev and production defaults to Redis when the variable is omitted.
- `X-Forwarded-For` is used for rate-limit keys only when `TRUST_PROXY=true`; otherwise the socket/client IP is used to prevent header spoofing.
- The Redis-backed limiter fails closed with HTTP 503 if the shared store is unavailable.
- Authenticated workspace `POST` requests may send `Idempotency-Key` (1–128 chars from `[A-Za-z0-9._:-]`); successful responses are cached in workspace-isolated `idempotency_records` for `IDEMPOTENCY_TTL_SECONDS` (default `86400`), replayed with `x-idempotent-replay: true`, and rejected with 409 when the same key is reused with a different payload. Failed responses are not cached; secret-returning `/developer/api-keys` responses are not cached.
- Break-glass database access is audited and time-limited.
