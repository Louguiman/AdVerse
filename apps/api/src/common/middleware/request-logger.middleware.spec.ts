import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { NextFunction, Request, Response } from 'express';
import { RequestLoggerMiddleware } from './request-logger.middleware';
import { createStructuredLogger, logLevelForStatus, redactLogValue, redactString } from '../logging/structured-logger';

async function main() {
  assert.equal(logLevelForStatus(200), 'info');
  assert.equal(logLevelForStatus(404), 'warn');
  assert.equal(logLevelForStatus(500), 'error');
  assert.equal(redactString('Bearer sk-secret-123 admin@example.com'), 'Bearer [REDACTED] [REDACTED]');
  assert.equal(redactString('Basic dXNlcjpwYXNz'), 'Basic [REDACTED]');

  const redacted = redactLogValue({
    authorization: 'Bearer abc',
    nested: { apiKey: 'abc', safe: 'ok' },
    message: 'token=abc email=admin@example.com',
  }) as Record<string, unknown>;
  assert.equal(redacted.authorization, '[REDACTED]');
  assert.equal((redacted.nested as Record<string, unknown>).apiKey, '[REDACTED]');
  assert.equal((redacted.nested as Record<string, unknown>).safe, 'ok');
  assert.equal(redacted.message, 'token=[REDACTED] email=[REDACTED]');

  const lines: string[] = [];
  const logger = createStructuredLogger({ component: 'test' }, {}, (line) => lines.push(line));
  logger.warn('test.event', { password: 'secret', safe: true });
  const structured = JSON.parse(lines[0]) as Record<string, unknown>;
  assert.equal(structured.level, 'warn');
  assert.equal(structured.event, 'test.event');
  assert.equal(structured.component, 'test');
  assert.equal(structured.password, '[REDACTED]');
  assert.equal(structured.safe, true);

  const requestLines: string[] = [];
  const middleware = new RequestLoggerMiddleware(
    createStructuredLogger({ component: 'http' }, {}, (line) => requestLines.push(line)),
  );
  const req = {
    method: 'GET',
    originalUrl: '/api/v1/auth/login?token=abc&email=admin@example.com',
    requestId: 'request-1',
  } as unknown as Request & { requestId?: string };
  const res = new EventEmitter() as EventEmitter & { statusCode: number };
  res.statusCode = 401;
  let nextCalls = 0;
  const next: NextFunction = () => {
    nextCalls += 1;
  };
  middleware.use(req, res as unknown as Response, next);
  assert.equal(nextCalls, 1);
  res.emit('finish');

  const requestEntry = JSON.parse(requestLines[0]) as Record<string, unknown>;
  assert.equal(requestEntry.level, 'warn');
  assert.equal(requestEntry.event, 'http_request');
  assert.equal(requestEntry.requestId, 'request-1');
  assert.equal(requestEntry.method, 'GET');
  assert.equal(requestEntry.status, 401);
  assert.equal(requestEntry.path, '/api/v1/auth/login');
  assert.equal(typeof requestEntry.durationMs, 'number');

  console.log('request logger spec: OK');
}

void main();
