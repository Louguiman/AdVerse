import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resetApiEnvCacheForTests } from '../../config/env';
import { RedisRateLimitStore } from './redis-rate-limit.store';

async function main() {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
  process.env.JWT_ACCESS_SECRET = 'test-secret';
  process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
  resetApiEnvCacheForTests();

  const key = `spec:${randomUUID()}`;
  const first = new RedisRateLimitStore(process.env.REDIS_URL);
  const second = new RedisRateLimitStore(process.env.REDIS_URL);
  try {
    const initial = await first.take(key, 60_000);
    assert.equal(initial.count, 1);
    assert.ok(initial.resetAt > Date.now());

    const shared = await second.take(key, 60_000);
    assert.equal(shared.count, 2);
    assert.ok(shared.resetAt > Date.now());

    const third = await first.take(key, 60_000);
    assert.equal(third.count, 3);
    assert.ok(third.resetAt >= shared.resetAt);
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
  console.log('redis rate limit store spec: OK');
}

void main();
