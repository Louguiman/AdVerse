import 'reflect-metadata';
import assert from 'node:assert/strict';
import { ArgumentsHost, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { metricsRegistry } from '../metrics/metrics.registry';
import type { StructuredLogger } from '../logging/structured-logger';

metricsRegistry.reset();

function hostFor(path: string) {
  const req = { method: 'POST', originalUrl: path, requestId: 'req-1', traceId: 'trace-1' };
  const res = {
    statusCode: 0,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
  return {
    req,
    res,
    host: {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ArgumentsHost,
  };
}

const events: Array<{ event: string; fields?: Record<string, unknown> }> = [];
const logger: StructuredLogger = {
  log(level, event, fields) { events.push({ event, fields }); },
  info(event, fields) { events.push({ event, fields }); },
  warn(event, fields) { events.push({ event, fields }); },
  error(event, fields) { events.push({ event, fields }); },
};
const filter = new HttpExceptionFilter(logger);

const unhandled = hostFor('/api/v1/portfolios?secret=do-not-leak');
filter.catch(new Error(' Authorization: Bearer super-secret-token '), unhandled.host);
assert.equal(unhandled.res.statusCode, HttpStatus.INTERNAL_SERVER_ERROR);
assert.equal((unhandled.res.body as any).message, 'Internal server error');
assert.equal((unhandled.res.body as any).requestId, 'req-1');
assert.equal(events.length, 1);
assert.equal(events[0].event, 'unhandled_error');
assert.equal(events[0].fields?.traceId, 'trace-1');
assert.match(metricsRegistry.render(), /api_unhandled_errors_total\{path="\/api\/v1\/portfolios"\} 1/);

const bad = hostFor('/api/v1/portfolios');
filter.catch(new BadRequestException('token=abc123 is invalid'), bad.host);
assert.equal(bad.res.statusCode, HttpStatus.BAD_REQUEST);
assert.equal((bad.res.body as any).message, 'token=[REDACTED] is invalid');
assert.equal(events.length, 1);

const customHttp = hostFor('/api/v1/portfolios');
filter.catch(new HttpException('custom failure', HttpStatus.CONFLICT), customHttp.host);
assert.equal(customHttp.res.statusCode, HttpStatus.CONFLICT);
assert.equal((customHttp.res.body as any).message, 'custom failure');
assert.equal(events.length, 1);

console.log('http exception filter spec: OK');
