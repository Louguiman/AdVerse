import 'reflect-metadata';
import assert from 'node:assert/strict';
import type { Response } from 'express';
import { parseTraceparent, parseTraceparentSpanId, RequestContextMiddleware, type RequestWithId } from './request-context.middleware';
import { RequestLoggerMiddleware } from './request-logger.middleware';
import { createStructuredLogger } from '../logging/structured-logger';

const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
const traceparent = `00-${traceId}-00f067aa0ba902b7-01`;

assert.equal(parseTraceparent(traceparent), traceId);
assert.equal(parseTraceparent(traceparent.toUpperCase()), traceId);
assert.equal(parseTraceparent(`00-${'0'.repeat(32)}-00f067aa0ba902b7-01`), null);
assert.equal(parseTraceparent('00-short'), null);
assert.equal(parseTraceparentSpanId(traceparent), '00f067aa0ba902b7');
assert.equal(parseTraceparentSpanId('00-invalid'), null);

const headers: Record<string, string> = {};
const res = {
  setHeader: (key: string, value: string) => {
    headers[key] = value;
    return res;
  },
  on: () => res,
  statusCode: 200,
} as unknown as Response;

const middleware = new RequestContextMiddleware();
const req = {
  header: (name: string) => ({
    'x-correlation-id': 'corr-123',
    traceparent,
  }[name.toLowerCase()]),
} as unknown as RequestWithId;
let called = false;
middleware.use(req, res, () => { called = true; });
assert.equal(called, true);
assert.equal(req.requestId, 'corr-123');
assert.equal(req.traceId, traceId);
assert.equal(req.parentSpanId, '00f067aa0ba902b7');
assert.equal(headers['x-request-id'], 'corr-123');
assert.equal(headers['x-trace-id'], traceId);

const invalidReq = {
  header: (name: string) => ({
    'x-request-id': 'bad;header',
    traceparent: '00-invalid',
  }[name.toLowerCase()]),
} as unknown as RequestWithId;
const invalidHeaders: Record<string, string> = {};
const invalidRes = {
  setHeader: (key: string, value: string) => {
    invalidHeaders[key] = value;
    return invalidRes;
  },
} as unknown as Response;
middleware.use(invalidReq, invalidRes, () => undefined);
assert.match(invalidHeaders['x-request-id'], /^[0-9a-f-]{36}$/);
assert.equal(invalidHeaders['x-trace-id'], undefined);

const logged: Array<{ level: string; event: string; traceId?: string; requestId?: string }> = [];
const loggerMiddleware = new RequestLoggerMiddleware(
  createStructuredLogger({}, {}, (line) => logged.push(JSON.parse(line))),
);
const finishListeners: Array<() => void> = [];
const loggerRes = {
  on: (event: string, cb: () => void) => { if (event === 'finish') finishListeners.push(cb); return loggerRes; },
  statusCode: 200,
} as unknown as Response;
loggerMiddleware.use({ method: 'GET', originalUrl: '/api/v1/health', requestId: 'corr-123', traceId } as RequestWithId, loggerRes, () => undefined);
finishListeners.forEach((cb) => cb());
assert.equal(logged.length, 1);
assert.equal(logged[0].traceId, traceId);
assert.equal(logged[0].requestId, 'corr-123');

console.log('request context spec: OK');
