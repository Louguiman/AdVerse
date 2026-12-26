import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NextFunction, Response } from 'express';
import { getApiEnv, resetApiEnvCacheForTests } from '../../config/env';
import type { RequestWithId } from '../middleware/request-context.middleware';
import { exportOtlpSpans, resolveTracesEndpoint, traceExportConfig, type SpanRecord } from './otlp-exporter';
import { TraceExportMiddleware } from './trace-export.middleware';

const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
const parentSpanId = '00f067aa0ba902b7';
const span: SpanRecord = {
  traceId,
  spanId: 'a1b2c3d4e5f60718',
  parentSpanId,
  name: 'GET /api/v1/health',
  startMs: 1_700_000_000_000,
  endMs: 1_700_000_000_050,
  statusCode: 'OK',
  attributes: { 'http.method': 'GET', 'http.route': '/api/v1/health', 'http.status_code': 200 },
};

const savedEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  OTEL_TRACES_EXPORTER: process.env.OTEL_TRACES_EXPORTER,
  OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT,
  OTEL_SERVICE_NAME: process.env.OTEL_SERVICE_NAME,
};
process.env.DATABASE_URL ??= 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
delete process.env.OTEL_TRACES_EXPORTER;
delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
delete process.env.OTEL_SERVICE_NAME;
resetApiEnvCacheForTests();

async function main() {
  try {
  assert.equal(getApiEnv().otelTracesExporter, 'none');
  assert.equal(resolveTracesEndpoint(getApiEnv()), null);

  process.env.OTEL_TRACES_EXPORTER = 'otlp';
  resetApiEnvCacheForTests();
  assert.throws(() => getApiEnv(), /OTEL_EXPORTER_OTLP_ENDPOINT or OTEL_EXPORTER_OTLP_TRACES_ENDPOINT/);

  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = 'http://127.0.0.1:4318/';
  process.env.OTEL_SERVICE_NAME = 'adverse-test';
  resetApiEnvCacheForTests();
  assert.equal(resolveTracesEndpoint(getApiEnv()), 'http://127.0.0.1:4318/v1/traces');

  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = 'https://collector.local/custom';
  resetApiEnvCacheForTests();
  assert.equal(resolveTracesEndpoint(getApiEnv()), 'https://collector.local/custom');

  process.env.OTEL_TRACES_EXPORTER = 'jaeger';
  resetApiEnvCacheForTests();
  assert.throws(() => getApiEnv(), /Invalid OTEL_TRACES_EXPORTER/);

  process.env.OTEL_TRACES_EXPORTER = 'otlp';
  resetApiEnvCacheForTests();
  const config = traceExportConfig(getApiEnv());
  let sent = false;
  const send = (async (url: string, init?: RequestInit) => {
    sent = true;
    assert.equal(url, 'https://collector.local/custom');
    assert.equal((init?.headers as Record<string, string>)['content-type'], 'application/json');
    const payload = JSON.parse(String(init?.body)) as {
      resourceSpans: Array<{
        resource: { attributes: Array<{ key: string; value: { stringValue: string } }> };
        scopeSpans: Array<{ spans: Array<{
          traceId: string;
          spanId: string;
          parentSpanId: string;
          startTimeUnixNano: string;
          endTimeUnixNano: string;
          status: { code: string };
          attributes: Array<{ key: string; value: { stringValue?: string; intValue?: string } }>;
        }> }>;
      }>;
    };
    const resource = payload.resourceSpans[0].resource.attributes;
    assert.equal(resource.find((item) => item.key === 'service.name')?.value.stringValue, 'adverse-test');
    const exported = payload.resourceSpans[0].scopeSpans[0].spans[0];
    assert.equal(exported.traceId, traceId);
    assert.equal(exported.spanId, 'a1b2c3d4e5f60718');
    assert.equal(exported.parentSpanId, parentSpanId);
    assert.equal(exported.startTimeUnixNano, '1700000000000000000');
    assert.equal(exported.endTimeUnixNano, '1700000000050000000');
    assert.equal(exported.status.code, 'OK');
    assert.deepEqual(exported.attributes, [
      { key: 'http.method', value: { stringValue: 'GET' } },
      { key: 'http.route', value: { stringValue: '/api/v1/health' } },
      { key: 'http.status_code', value: { intValue: '200' } },
    ]);
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch;
  assert.equal(await exportOtlpSpans([span], config, send), true);
  assert.equal(sent, true);
  assert.equal(await exportOtlpSpans([], config, send), false);
  assert.equal(sent, true);
  assert.equal(await exportOtlpSpans([span], { ...config, endpoint: null }, send), false);
  assert.equal(await exportOtlpSpans([span], config, (async () => { throw new Error('collector down'); }) as unknown as typeof fetch), false);

  const received: string[] = [];
  const collector = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => { body += chunk.toString(); });
    request.on('end', () => { received.push(body); response.statusCode = 200; response.end(); });
  });
  await new Promise<void>((resolve) => collector.listen(0, '127.0.0.1', resolve));
  collector.unref();
  const collectorPort = (collector.address() as AddressInfo).port;
  try {
    delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = `http://127.0.0.1:${collectorPort}`;
    resetApiEnvCacheForTests();
    const finishListeners: Array<() => void> = [];
    const res = {
      on: (event: string, cb: () => void) => { if (event === 'finish') finishListeners.push(cb); return res; },
      statusCode: 500,
    } as unknown as Response;
    const req = {
      method: 'GET',
      originalUrl: '/api/v1/portfolios/12345678-1234-4234-8234-123456789012?token=super-secret',
      requestId: 'corr-123',
      traceId,
      parentSpanId,
      header: () => undefined,
    } as unknown as RequestWithId;
    let called = false;
    new TraceExportMiddleware().use(req, res, (() => { called = true; }) as NextFunction);
    assert.equal(called, true);
    finishListeners.forEach((cb) => cb());
    for (let i = 0; i < 50 && received.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
    assert.equal(received.length, 1);
    assert.match(received[0], new RegExp(traceId));
    assert.match(received[0], /"http\.route","value":\{"stringValue":"\/api\/v1\/portfolios\/:id"\}/);
    assert.doesNotMatch(received[0], /super-secret/);
    assert.match(received[0], /"status":\{"code":"ERROR"\}/);
  } finally {
    await new Promise<void>((resolve) => collector.close(() => resolve()));
  }

  console.log('otlp trace exporter spec: OK');
  } finally {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetApiEnvCacheForTests();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
