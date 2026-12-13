# ADVERSE Worker

Outbox dispatcher + BullMQ workers for ADVERSE background jobs.

## Run
```bash
DATABASE_URL=... REDIS_URL=... JWT_ACCESS_SECRET=... pnpm --filter @adverse/worker dev
```

## Queues
`adverse-events`, `signal-collection`, `keyword-enrichment`, `competitor-analysis`, `market-estimation`, `opportunity-scoring`.

## Dead letters
Failed outbox events are marked `dead_lettered_at` after the final BullMQ attempt.

Replay one workspace (required), optionally filtered by event type:
```bash
WORKSPACE_ID=<uuid> [EVENT_TYPE=signal.collect_requested] [LIMIT=100] \
DATABASE_URL=... pnpm --filter @adverse/worker replay:dead-letters
```
