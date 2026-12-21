# Async Operations Runbook

## Scope

BullMQ workers, outbox dispatch, dead-letter replay, usage reconciliation, and compliance/monetization/analytics async handlers.

## Signals

- `GET /api/v1/health/ready` returns 503.
- `GET /api/v1/health/slo` shows missing objectives context during incident review.
- Outbox rows remain `pending` with stale `updated_at`.
- Dead-letter queue growth or repeated worker job failures.
- Usage/cost reports show missing, zero, or duplicate usage.

## Safe Checks

```bash
# API health
curl -fsS http://127.0.0.1:3001/api/v1/health/live
curl -fsS http://127.0.0.1:3001/api/v1/health/ready
curl -fsS http://127.0.0.1:3001/api/v1/health/slo

# DB/Redis reachable in local compose
docker compose -f infrastructure/compose/docker-compose.yml ps

# Typecheck/tests before replaying code changes
pnpm typecheck
```

## Outbox Stuck Reconciliation

Use when events are `pending` but not delivered and the worker may have missed a dispatch.

```bash
DATABASE_URL=... REDIS_URL=... pnpm --filter @adverse/worker reconcile:outbox
```

Optional env:
- `STALE_AFTER_MS` default worker env value.
- `LIMIT` to cap scanned events.

The reconciler re-dispatches stale pending events using the normal queue routes. It does not mark business side effects complete; handlers must remain idempotent.

## Dead-Letter Replay

Only replay after fixing the root cause. Replay is workspace-scoped.

```bash
DATABASE_URL=... REDIS_URL=... WORKSPACE_ID=<workspace-id> pnpm --filter @adverse/worker replay:dead-letters
```

Optional env:
- `EVENT_TYPE` replay only one event type.
- `LIMIT` cap replay count.

For non-idempotent external side effects, verify provider-side state before replay.

## Usage / Cost Reconciliation

```bash
# Report missing/zero/duplicate usage
DATABASE_URL=... pnpm --filter @adverse/worker reconcile:usage

# Backfill missing costs from gateway pricing
DATABASE_URL=... pnpm --filter @adverse/worker backfill:usage-costs

# Dry-run duplicate cleanup (default)
DATABASE_URL=... pnpm --filter @adverse/worker cleanup:duplicate-usage

# Apply duplicate cleanup
DATABASE_URL=... DRY_RUN=false pnpm --filter @adverse/worker cleanup:duplicate-usage
```

Optional env:
- `WORKSPACE_ID`
- `SINCE_HOURS`
- `LIMIT`

## Rollback / Stop

- Stop rollout or scale worker replicas to zero if a bad handler is amplifying side effects.
- Do not blindly replay dead letters during active incident.
- After fix, deploy, run migration gate if schema changed, reconcile outbox, then replay only affected dead letters.
