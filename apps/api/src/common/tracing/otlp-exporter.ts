import { randomBytes } from 'node:crypto';
import type { ApiEnv } from '../../config/env';

export type SpanAttributes = Record<string, string | number | boolean>;

export interface SpanRecord {
  traceId: string;
  spanId?: string;
  parentSpanId?: string;
  name: string;
  startMs: number;
  endMs: number;
  statusCode: 'OK' | 'ERROR';
  attributes: SpanAttributes;
}

export interface TraceExportConfig {
  endpoint: string | null;
  serviceName: string;
  deploymentEnvironment: string;
  timeoutMs: number;
}

export function resolveTracesEndpoint(env: ApiEnv): string | null {
  if (env.otelTracesExporter !== 'otlp') return null;
  return env.otelExporterOtlpTracesEndpoint
    ?? (env.otelExporterOtlpEndpoint ? `${env.otelExporterOtlpEndpoint}/v1/traces` : null);
}

export function traceExportConfig(env: ApiEnv): TraceExportConfig {
  return {
    endpoint: resolveTracesEndpoint(env),
    serviceName: env.otelServiceName,
    deploymentEnvironment: env.nodeEnv,
    timeoutMs: 2000,
  };
}

function toOtlpAttributes(attributes: SpanAttributes): Array<{ key: string; value: { stringValue?: string; intValue?: string; boolValue?: boolean } }> {
  return Object.entries(attributes).map(([key, value]) => ({
    key,
    value: typeof value === 'string'
      ? { stringValue: value }
      : typeof value === 'boolean'
        ? { boolValue: value }
        : { intValue: String(Math.trunc(value)) },
  }));
}

function toUnixNano(ms: number): string {
  return (BigInt(Math.trunc(ms)) * 1_000_000n).toString();
}

export function buildOtlpTracePayload(spans: SpanRecord[], config: TraceExportConfig): Record<string, unknown> {
  return {
    resourceSpans: [{
      resource: {
        attributes: toOtlpAttributes({
          'service.name': config.serviceName,
          'deployment.environment': config.deploymentEnvironment,
        }),
      },
      scopeSpans: [{
        scope: { name: 'adverse-api' },
        spans: spans.map((span) => ({
          traceId: span.traceId,
          spanId: span.spanId ?? randomBytes(8).toString('hex'),
          ...(span.parentSpanId ? { parentSpanId: span.parentSpanId } : {}),
          name: span.name,
          startTimeUnixNano: toUnixNano(span.startMs),
          endTimeUnixNano: toUnixNano(span.endMs),
          attributes: toOtlpAttributes(span.attributes),
          status: { code: span.statusCode },
        })),
      }],
    }],
  };
}

export async function exportOtlpSpans(
  spans: SpanRecord[],
  config: TraceExportConfig,
  send: typeof fetch = fetch,
): Promise<boolean> {
  if (!config.endpoint || spans.length === 0) return false;
  try {
    const response = await send(config.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildOtlpTracePayload(spans, config)),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    await response.arrayBuffer();
    return response.ok;
  } catch {
    return false;
  }
}
