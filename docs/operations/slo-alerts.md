# SLOs and Alerting Baseline

## Service SLOs

| SLI | Objective | Window | Notes |
|---|---|---:|---|
| API availability (`/api/v1/health/ready`) | 99.9% | 30 days | Excludes planned maintenance windows |
| API success rate (non-5xx) | 99.5% | 30 days | Measured at edge or service metrics |
| API latency (p95, authenticated read/write) | < 400 ms | 30 days | Excludes large export/download endpoints |
| Outbox dispatch freshness (oldest pending) | < 300 s | 30 days | Worker/outbox reconciler must keep backlog fresh |
| Dead-letter rate | 0 unexpected growth | 7 days | Any growth requires triage/runbook action |

## Alert Baseline

`infrastructure/monitoring/alerts.yaml` defines PrometheusRule alerts for:
- API down / high 5xx / high p95 latency
- Worker down
- Outbox oldest pending age
- Dead-letter growth

These are baseline expressions. Metric names must be aligned with the actual metrics backend during observability rollout (P8.4/P8.5). Until metrics are emitted, treat this file as a deploy-ready template, not an active guarantee.

## Response

- API down / high 5xx: follow `docs/runbooks/incident-response.md` and `docs/runbooks/rollback.md`.
- Outbox/dead-letter alerts: follow `docs/runbooks/async-ops.md`.
- Data loss/restore alerts or drills: follow `docs/runbooks/disaster-recovery.md`.
- On-call ownership/escalation: `docs/runbooks/on-call.md`.
