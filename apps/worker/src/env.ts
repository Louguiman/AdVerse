export interface WorkerEnv {
  nodeEnv: string;
  redisUrl: string;
  outboxPollMs: number;
  outboxReconcileMs: number;
  outboxStaleAfterMs: number;
  approvalTimeoutSweepMs: number;
  workerConcurrency: number;
  metricsPort: number;
}

let cached: WorkerEnv | null = null;

function optionalPositiveInt(name: string, fallback: number): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`Invalid positive integer env ${name}: ${value}`);
  return parsed;
}

export function resetWorkerEnvCacheForTests(): void {
  cached = null;
}

export function getWorkerEnv(): WorkerEnv {
  if (cached) return cached;
  cached = {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    redisUrl: process.env.REDIS_URL?.trim() || 'redis://localhost:6379',
    outboxPollMs: optionalPositiveInt('OUTBOX_POLL_MS', 2000),
    outboxReconcileMs: optionalPositiveInt('OUTBOX_RECONCILE_MS', 30_000),
    outboxStaleAfterMs: optionalPositiveInt('OUTBOX_STALE_AFTER_MS', 60_000),
    approvalTimeoutSweepMs: optionalPositiveInt('APPROVAL_TIMEOUT_SWEEP_MS', 60_000),
    workerConcurrency: optionalPositiveInt('WORKER_CONCURRENCY', 5),
    metricsPort: optionalPositiveInt('WORKER_METRICS_PORT', 9464),
  };
  return cached;
}
