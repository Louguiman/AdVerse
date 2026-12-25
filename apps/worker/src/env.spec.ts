import assert from 'node:assert/strict';
import { getWorkerEnv, resetWorkerEnvCacheForTests } from './env';

function clearEnv(): void {
  delete process.env.NODE_ENV;
  delete process.env.REDIS_URL;
  delete process.env.OUTBOX_POLL_MS;
  delete process.env.OUTBOX_RECONCILE_MS;
  delete process.env.OUTBOX_STALE_AFTER_MS;
  delete process.env.APPROVAL_TIMEOUT_SWEEP_MS;
  delete process.env.WORKER_CONCURRENCY;
  delete process.env.WORKER_METRICS_PORT;
}

clearEnv();
resetWorkerEnvCacheForTests();
assert.deepEqual(getWorkerEnv(), {
  nodeEnv: 'development',
  redisUrl: 'redis://localhost:6379',
  outboxPollMs: 2000,
  outboxReconcileMs: 30_000,
  outboxStaleAfterMs: 60_000,
  approvalTimeoutSweepMs: 60_000,
  workerConcurrency: 5,
  metricsPort: 9464,
});

process.env.NODE_ENV = 'test';
process.env.REDIS_URL = 'redis://127.0.0.1:6380';
process.env.OUTBOX_POLL_MS = '250';
process.env.OUTBOX_RECONCILE_MS = '15000';
process.env.OUTBOX_STALE_AFTER_MS = '45000';
process.env.APPROVAL_TIMEOUT_SWEEP_MS = '30000';
process.env.WORKER_CONCURRENCY = '9';
process.env.WORKER_METRICS_PORT = '9465';
resetWorkerEnvCacheForTests();
assert.deepEqual(getWorkerEnv(), {
  nodeEnv: 'test',
  redisUrl: 'redis://127.0.0.1:6380',
  outboxPollMs: 250,
  outboxReconcileMs: 15_000,
  outboxStaleAfterMs: 45_000,
  approvalTimeoutSweepMs: 30_000,
  workerConcurrency: 9,
  metricsPort: 9465,
});

process.env.OUTBOX_POLL_MS = '0';
resetWorkerEnvCacheForTests();
assert.throws(() => getWorkerEnv(), /Invalid positive integer env OUTBOX_POLL_MS/);
resetWorkerEnvCacheForTests();
process.env.OUTBOX_POLL_MS = '250';
process.env.WORKER_CONCURRENCY = '1.5';
assert.throws(() => getWorkerEnv(), /Invalid positive integer env WORKER_CONCURRENCY/);

process.env.WORKER_CONCURRENCY = '5';
process.env.WORKER_METRICS_PORT = '70000';
assert.throws(() => getWorkerEnv(), /Invalid positive integer env WORKER_METRICS_PORT/);
resetWorkerEnvCacheForTests();
process.env.WORKER_METRICS_PORT = '9465';
process.env.REDIS_URL = 'http://127.0.0.1:6379';
assert.throws(() => getWorkerEnv(), /Invalid protocol for REDIS_URL/);
resetWorkerEnvCacheForTests();
process.env.REDIS_URL = 'redis://127.0.0.1:6380';
process.env.NODE_ENV = 'staging';
assert.throws(() => getWorkerEnv(), /Invalid NODE_ENV/);

clearEnv();
resetWorkerEnvCacheForTests();
console.log('worker env spec: OK');
