# Incident Response Runbook

## Severity

- SEV-1: confirmed tenant data exposure, auth bypass, data loss, or sustained full outage.
- SEV-2: major feature outage, stuck critical async processing, or degraded billing/monetization correctness.
- SEV-3: partial degradation with workaround.

## First 15 Minutes

1. Acknowledge incident and assign incident lead.
2. Capture start time, affected environment, and suspected blast radius.
3. Check health/SLO:
   - `GET /api/v1/health/live`
   - `GET /api/v1/health/ready`
   - `GET /api/v1/health/slo`
4. Check recent deploys and migration-gate status.
5. If tenant isolation or secret exposure suspected, stop rollout and restrict access.

## Containment

- Data exposure/auth bypass: disable affected surface, rotate secrets/keys, preserve audit evidence.
- Bad deploy: roll back using `docs/runbooks/rollback.md` only when schema-compatible.
- Async backlog/failure storm: pause or scale down worker, fix root cause, reconcile outbox, replay dead letters selectively.
- DB incident: use read-only/maintenance posture as needed; follow `docs/runbooks/disaster-recovery.md`.

## Evidence

- Preserve logs, request IDs, audit logs, deployment SHA, migration version, and queue/outbox counts.
- Do not delete dead-letter or audit records during investigation.

## Communications

- Internal: incident lead posts updates every 15-30 minutes.
- External: status/update only after scope is confirmed; include impact, workaround, next update time.

## Recovery

- Verify health ready, SLO endpoint, error rate, queue lag, and critical user flows.
- For data correctness issues, run targeted reconciliation (outbox/usage/cost/monetization) with workspace scope.

## Post-Incident

- Record timeline, root cause, customer/tenant impact, and corrective actions.
- Add regression test, alert, or runbook update before closing.
