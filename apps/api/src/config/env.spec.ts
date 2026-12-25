import 'reflect-metadata';
import assert from 'node:assert/strict';
import { getApiEnv, resetApiEnvCacheForTests } from './env';

const keys = [
  'NODE_ENV', 'DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_ISSUER', 'JWT_AUDIENCE',
  'API_PORT', 'CORS_ORIGINS', 'TRUST_PROXY', 'RATE_LIMIT_BACKEND', 'REDIS_URL',
  'RATE_LIMIT_WINDOW_MS', 'RATE_LIMIT_MAX', 'AUTH_RATE_LIMIT_MAX', 'IDEMPOTENCY_TTL_SECONDS',
];
const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

function reset() {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
  resetApiEnvCacheForTests();
}

function expectInvalid(mutate: () => void, pattern: RegExp) {
  reset();
  process.env.DATABASE_URL = 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
  mutate();
  let message = '';
  try {
    getApiEnv();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  assert.match(message, pattern);
}

try {
  reset();
  process.env.DATABASE_URL = 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
  process.env.CORS_ORIGINS = 'https://app.example.com/, http://localhost:3002';
  const env = getApiEnv();
  assert.equal(env.port, 3001);
  assert.deepEqual(env.corsOrigins, ['https://app.example.com', 'http://localhost:3002']);
  assert.equal(env.rateLimitBackend, 'memory');

  expectInvalid(() => { process.env.NODE_ENV = 'staging'; }, /Invalid NODE_ENV/);
  expectInvalid(() => { process.env.DATABASE_URL = 'mysql://localhost/db'; }, /Invalid DATABASE_URL protocol/);
  expectInvalid(() => { process.env.API_PORT = '70000'; }, /Invalid positive integer env API_PORT/);
  expectInvalid(() => { process.env.API_PORT = 'not-a-number'; }, /Invalid positive integer env API_PORT/);
  expectInvalid(() => { process.env.CORS_ORIGINS = 'https://app.example.com/path'; }, /Invalid CORS origin/);
  expectInvalid(() => { process.env.CORS_ORIGINS = 'ftp://app.example.com'; }, /Invalid CORS origin/);
  expectInvalid(() => { process.env.REDIS_URL = 'http://127.0.0.1:6379'; }, /Invalid protocol for REDIS_URL/);
  expectInvalid(() => { process.env.RATE_LIMIT_BACKEND = 'postgres'; }, /Invalid RATE_LIMIT_BACKEND/);
  expectInvalid(() => { process.env.IDEMPOTENCY_TTL_SECONDS = '0'; }, /Invalid positive integer env IDEMPOTENCY_TTL_SECONDS/);
  expectInvalid(() => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_ACCESS_SECRET = 'dev-insecure-change-me';
  }, /JWT_ACCESS_SECRET must be set in production/);
  console.log('api env spec: OK');
} finally {
  reset();
}
