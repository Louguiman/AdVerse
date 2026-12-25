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

function optionalPositiveInt(name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > max) throw new Error(`Invalid positive integer env ${name}: ${value}`);
  return parsed;
}

function optionalRedisUrl(): string {
  const value = process.env.REDIS_URL?.trim() || 'redis://localhost:6379';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid URL env REDIS_URL: ${value}`);
  }
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') throw new Error(`Invalid protocol for REDIS_URL: ${url.protocol}`);
  return value;
}

export function resetWorkerEnvCacheForTests(): void {
  cached = null;
}

export function getWorkerEnv(): WorkerEnv {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error(`Invalid NODE_ENV: ${nodeEnv}`);
  cached = {
    nodeEnv,
    redisUrl: optionalRedisUrl(),
    outboxPollMs: optionalPositiveInt('OUTBOX_POLL_MS', 2000),
    outboxReconcileMs: optionalPositiveInt('OUTBOX_RECONCILE_MS', 30_000),
    outboxStaleAfterMs: optionalPositiveInt('OUTBOX_STALE_AFTER_MS', 60_000),
    approvalTimeoutSweepMs: optionalPositiveInt('APPROVAL_TIMEOUT_SWEEP_MS', 60_000),
    workerConcurrency: optionalPositiveInt('WORKER_CONCURRENCY', 5),
    metricsPort: optionalPositiveInt('WORKER_METRICS_PORT', 9464, 65535),
  };
  return cached;
}
