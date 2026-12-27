# SLOs and Alerting Baseline

## Service SLOs

| SLI | Objective | Window | Notes |
|---|---|---:|---|
| API availability (`/api/v1/health/ready`) | 99.9% | 30 days | Excludes planned maintenance windows |
| API success rate (non-5xx) | 99.5% | 30 days | Measured at edge or service metrics |
| API latency (p95, authenticated read/write) | < 400 ms | 30 days | Excludes large export/download endpoints |
| Outbox dispatch freshness (oldest pending) | < 300 s | 30 days | Worker/outbox reconciler must keep backlog fresh |
| Dead-letter rate | 0 unexpected growth | 7 days | Any growth requires triage/runbook action |
| Database probe health | 100% successful probes | 30 days | Worker `SELECT 1` probe; slow probes > 1s are warning-worthy |
| Authentication failure ratio | < 20% of login/refresh | 30 days | Fixed `reason` labels only; no credentials or identifiers in labels |
| Queue lag (oldest waiting/delayed BullMQ job) | < 300 s | 30 days | Measured per queue from BullMQ job timestamps |

## Alert Baseline

`infrastructure/monitoring/alerts.yaml` defines PrometheusRule alerts for:
- API down / high 5xx / high p95 latency / unhandled errors / authentication failure ratio
- Worker down
- Outbox oldest pending age / dead-letter growth
- Database probe unavailable / slow
- BullMQ queue lag / queue metrics unavailable

CI runs `node infrastructure/monitoring/verify-alerts.mjs` to assert required alert names and that every PromQL metric identifier is emitted by the API, worker, or Kubernetes `up` target.

Baseline alerts are defined in `infrastructure/monitoring/alerts.yaml` (`AdverseApiDown`, `AdverseApiHigh5xxRate`, `AdverseApiHighLatencyP95`, `AdverseApiUnhandledErrors`, `AdverseWorkerDown`, `AdverseOutboxOldestPendingAge`, `AdverseDeadLetterGrowth`).

The API exposes Prometheus-format HTTP metrics at `GET /api/v1/metrics`:
- `http_server_requests_total{method,path,status}`
- `http_server_request_duration_seconds_bucket{le,method,path,status}`
- `http_server_request_duration_seconds_sum{...}`
- `http_server_request_duration_seconds_count{...}`
- `api_unhandled_errors_total{path}`
- `api_auth_failures_total{reason}` (fixed reasons: `invalid_credentials`, `invalid_refresh_token`, `missing_user`)

Paths are normalized before labeling so IDs do not create unbounded label cardinality. Scrape config must add `job="adverse-api"`; the alert expressions already use that label. The API metrics endpoint is excluded from rate limiting and its own request accounting.

The worker exposes `adverse_db_up`, `adverse_db_query_duration_seconds`, `adverse_outbox_oldest_pending_age_seconds`, `adverse_dead_letter_total`, `adverse_queue_up{queue}`, `adverse_queue_waiting_jobs{queue}`, and `adverse_queue_oldest_waiting_age_seconds{queue}` at `GET /metrics` on `WORKER_METRICS_PORT` (default `9464`). `adverse_db_up` is rendered even when Postgres is unavailable so the alert can fire; `/health/ready` still returns 503 on DB failure. Queue lag includes both waiting and delayed BullMQ jobs and uses each queue's oldest job timestamp. `infrastructure/monitoring/servicemonitors.yaml` adds scrape targets and re-labels them with `job="adverse-api"` and `job="adverse-worker"`, matching the alert expressions. `adverse_dead_letter_total` is a current backlog gauge, so its alert fires while any dead letters remain unresolved for 15 minutes.

`infrastructure/load/api-smoke.mjs` provides a dependency-free HTTP smoke/load check (`SMOKE_BASE_URL`, `SMOKE_PATH`, `SMOKE_REQUESTS`, `SMOKE_CONCURRENCY`, `SMOKE_MAX_P95_MS`, `SMOKE_MAX_ERROR_RATE`) used in CI to gate builds on error rate and p95 latency against the built API binary.

## Response

- API down / high 5xx: follow `docs/runbooks/incident-response.md` and `docs/runbooks/rollback.md`.
- Authentication failure ratio: follow `docs/runbooks/incident-response.md`.
- Outbox/dead-letter/queue-lag/DB probe alerts: follow `docs/runbooks/async-ops.md`.
- Data loss/restore alerts or drills: follow `docs/runbooks/disaster-recovery.md`.
- On-call ownership/escalation: `docs/runbooks/on-call.md`.
