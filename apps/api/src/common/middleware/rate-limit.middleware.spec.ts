import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { resetApiEnvCacheForTests } from '../../config/env';
import { RateLimitMiddleware } from './rate-limit.middleware';

interface MockResponse {
  headers: Record<string, string | number>;
  statusCode: number;
  body: unknown;
  setHeader(name: string, value: string | number): MockResponse;
  status(code: number): MockResponse;
  json(payload: unknown): MockResponse;
}

function createRequest(ip: string, path: string, forwardedFor?: string): Request {
  return {
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
    ip,
    originalUrl: path,
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

function createResponse(): MockResponse {
  const response: MockResponse = {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name: string, value: string | number) {
      response.headers[name] = value;
      return response;
    },
    status(code: number) {
      response.statusCode = code;
      return response;
    },
    json(payload: unknown) {
      response.body = payload;
      return response;
    },
  };
  return response;
}

async function main() {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
  process.env.JWT_ACCESS_SECRET = 'test-secret';
  process.env.RATE_LIMIT_WINDOW_MS = '60000';
  process.env.RATE_LIMIT_MAX = '2';
  process.env.AUTH_RATE_LIMIT_MAX = '1';
  resetApiEnvCacheForTests();

  const middleware = new RateLimitMiddleware();
  let nextCalls = 0;
  const next: NextFunction = () => {
    nextCalls += 1;
  };

  for (let index = 0; index < 5; index += 1) {
    const res = createResponse();
    await middleware.use(createRequest('127.0.0.1', '/api/v1/health/ready'), res as unknown as Response, next);
    assert.equal(res.statusCode, 200);
  }
  for (let index = 0; index < 5; index += 1) {
    const res = createResponse();
    await middleware.use(createRequest('127.0.0.1', '/api/v1/metrics'), res as unknown as Response, next);
    assert.equal(res.statusCode, 200);
  }
  assert.equal(nextCalls, 10);

  const first = createResponse();
  await middleware.use(createRequest('10.0.0.1', '/api/v1/workspaces'), first as unknown as Response, next);
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers['x-ratelimit-limit'], '2');
  assert.equal(first.headers['x-ratelimit-remaining'], '1');

  const second = createResponse();
  await middleware.use(createRequest('10.0.0.1', '/api/v1/workspaces'), second as unknown as Response, next);
  assert.equal(second.statusCode, 200);
  assert.equal(second.headers['x-ratelimit-remaining'], '0');

  const third = createResponse();
  await middleware.use(createRequest('10.0.0.1', '/api/v1/workspaces'), third as unknown as Response, next);
  assert.equal(third.statusCode, 429);
  assert.ok(Number(third.headers['retry-after']) > 0);
  assert.deepEqual(third.body, {
    statusCode: 429,
    error: 'Too Many Requests',
    message: 'Rate limit exceeded',
    path: '/api/v1/workspaces',
    requestId: null,
  });

  const otherIp = createResponse();
  await middleware.use(createRequest('10.0.0.2', '/api/v1/workspaces'), otherIp as unknown as Response, next);
  assert.equal(otherIp.statusCode, 200);

  const authFirst = createResponse();
  await middleware.use(createRequest('10.0.0.3', '/api/v1/auth/login'), authFirst as unknown as Response, next);
  assert.equal(authFirst.statusCode, 200);
  assert.equal(authFirst.headers['x-ratelimit-limit'], '1');

  const authSecond = createResponse();
  await middleware.use(createRequest('10.0.0.3', '/api/v1/auth/login'), authSecond as unknown as Response, next);
  assert.equal(authSecond.statusCode, 429);

  const forwarded = createResponse();
  await middleware.use(createRequest('10.0.0.9', '/api/v1/workspaces', '203.0.113.4, 10.0.0.9'), forwarded as unknown as Response, next);
  assert.equal(forwarded.statusCode, 200);

  const spoofed = createResponse();
  await middleware.use(createRequest('10.0.0.1', '/api/v1/workspaces', '203.0.113.99'), spoofed as unknown as Response, next);
  assert.equal(spoofed.statusCode, 429);

  process.env.TRUST_PROXY = 'true';
  resetApiEnvCacheForTests();
  const trusted = new RateLimitMiddleware();
  const trustedFirst = createResponse();
  await trusted.use(createRequest('10.0.0.20', '/api/v1/workspaces', '203.0.113.10'), trustedFirst as unknown as Response, next);
  assert.equal(trustedFirst.statusCode, 200);
  const trustedSecond = createResponse();
  await trusted.use(createRequest('10.0.0.20', '/api/v1/workspaces', '203.0.113.11'), trustedSecond as unknown as Response, next);
  assert.equal(trustedSecond.statusCode, 200);

  const failing = new RateLimitMiddleware({
    async take() {
      throw new Error('store down');
    },
  });
  const unavailable = createResponse();
  await failing.use(createRequest('10.0.0.10', '/api/v1/workspaces'), unavailable as unknown as Response, next);
  assert.equal(unavailable.statusCode, 503);
  assert.equal(unavailable.headers['retry-after'], '1');
  assert.deepEqual(unavailable.body, {
    statusCode: 503,
    error: 'Service Unavailable',
    message: 'Rate limit store unavailable',
    path: '/api/v1/workspaces',
    requestId: null,
  });

  assert.equal(nextCalls, 17);
  console.log('rate limit spec: OK');
}

void main();
