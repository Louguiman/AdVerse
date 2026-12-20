# On-Call Runbook

## Service Objectives

The API publishes the current SLO contract at `GET /api/v1/health/slo`.

| Objective | Target | Indicator |
|---|---:|---|
| API availability | 99.9% / 30d | Non-5xx responses divided by all API responses |
| API latency | p95 < 500 ms / 30d | API response latency |
| Worker outbox lag | < 300 s / 30d | Age of oldest unprocessed outbox event |
| Webhook delivery success | 99% / 30d | Succeeded deliveries divided by attempts |

These are operating targets, not contractual commitments. Confirm customer-facing SLAs before publishing them externally.

## Severity

- **SEV-1:** Customer data exposure, cross-tenant access, authentication outage, destructive data loss, or API availability below 95%.
- **SEV-2:** Major workflow unavailable, sustained 5xx above 5%, outbox lag above 30 minutes, or webhook success below 90%.
- **SEV-3:** Degraded performance, single-provider failure with fallback, delayed background jobs, or non-urgent data-quality issue.
- **SEV-4:** Cosmetic issue, documentation gap, or non-production failure.

## First 10 Minutes

1. Acknowledge the page and declare an incident channel.
2. Check `GET /api/v1/health`, `/health/live`, `/health/ready`, and `/health/slo`.
3. Check Postgres and Redis status: `docker compose -f infrastructure/compose/docker-compose.yml ps`.
4. Identify whether the failure is API, worker/outbox, database, Redis, publisher runtime, or an external provider.
5. Stop unsafe automation if a kill switch is available. Do not run destructive SQL or replay non-idempotent external side effects without approval.
6. Record start time, symptoms, affected workspaces, and the last known good deployment.
7. For suspected data loss or corruption, open `docs/runbooks/disaster-recovery.md` and do not overwrite the primary database.

## Common Alerts

### API 5xx or Availability Drop

- Inspect recent application logs and request IDs.
- Check `/health/ready` and database connectivity.
- Roll back the latest deployment if the error rate began with it.
- Confirm tenant isolation is intact before resuming traffic.

### API Latency

- Check database connection saturation and slow queries.
- Check Redis/BullMQ health if request paths enqueue work.
- Disable expensive non-critical jobs or features using ops controls.
- Do not raise timeouts as the first fix.

### Worker Outbox Lag

- Check worker process health and Redis.
- Inspect `outbox_events` for oldest unprocessed rows and repeated `last_error`.
- Confirm the relevant event handler is deployed and idempotent.
- Replay dead letters only after identifying the root cause.

### Webhook Delivery Failures

- Inspect `webhook_deliveries.status`, `attempts`, `response_status`, and `last_error`.
- Verify the customer endpoint is reachable and returning 2xx.
- Redeliver only through the redelivery API; do not hand-edit delivery rows.
- Confirm signatures use the current timestamp and configured secret reference.

### Database or Redis Down

- Restore dependency availability first.
- Keep the API in readiness failure rather than serving partial tenant data.
- If data integrity is uncertain, freeze writes and start the DR procedure.

## Communication

- Post an initial update within 15 minutes, then at least every 30 minutes for SEV-1/SEV-2.
- State impact, suspected cause, mitigation in progress, and next update time.
- Do not include secrets, access tokens, customer PII, or raw webhook payloads in incident messages.

## Handoff Checklist

- Incident severity and current status.
- Confirmed impact and affected workspaces.
- Actions already taken and their results.
- Open hypotheses and unsafe actions to avoid.
- Next decision owner and update time.
