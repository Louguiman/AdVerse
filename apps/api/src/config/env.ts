function optionalBoolean(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`Invalid boolean env ${name}: ${value}`);
}

function optionalScore(name: string, fallback: number): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const score = Number(value);
  if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error(`Invalid score env ${name}: ${value}`);
  return score;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`Missing required env: ${name}`);
  return value;
}


function optionalPositiveInt(name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > max) throw new Error(`Invalid positive integer env ${name}: ${value}`);
  return parsed;
}

function optionalUrl(name: string, fallback: string, protocols: string[]): string {
  const value = process.env[name]?.trim() || fallback;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid URL env ${name}: ${value}`);
  }
  if (!protocols.includes(url.protocol)) throw new Error(`Invalid protocol for ${name}: ${url.protocol}`);
  return value;
}

function optionalEnum<T extends string>(name: string, fallback: T, allowed: readonly T[]): T {
  const value = process.env[name]?.trim().toLowerCase() ?? fallback;
  if (!allowed.includes(value as T)) throw new Error(`Invalid ${name}: ${value}`);
  return value as T;
}

function optionalHttpEndpoint(name: string): string | null {
  const value = process.env[name]?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid URL env ${name}: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`Invalid protocol for ${name}: ${url.protocol}`);
  return value.replace(/\/$/, '');
}

function optionalOrigins(): string[] {
  const value = process.env.CORS_ORIGINS?.trim();
  if (!value) return [];
  return value.split(',').map((item) => item.trim()).filter(Boolean).map((origin) => {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.pathname !== '/' || url.search || url.hash) {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    return url.origin;
  });
}

export type RateLimitBackend = 'memory' | 'redis';

export interface ApiEnv {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  agentsEnabled: boolean;
  agentActivationRequireEvaluation: boolean;
  agentActivationMinScore: number;
  corsOrigins: string[];
  trustProxy: boolean;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authRateLimitMax: number;
  rateLimitBackend: RateLimitBackend;
  redisUrl: string;
  idempotencyTtlSeconds: number;
  otelTracesExporter: 'none' | 'otlp';
  otelExporterOtlpEndpoint: string | null;
  otelExporterOtlpTracesEndpoint: string | null;
  otelServiceName: string;
}

let cached: ApiEnv | null = null;

export function resetApiEnvCacheForTests(): void {
  cached = null;
}

export function getApiEnv(): ApiEnv {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error(`Invalid NODE_ENV: ${nodeEnv}`);
  const databaseUrl = required('DATABASE_URL');
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) throw new Error('Invalid DATABASE_URL protocol');
  const jwtAccessSecret = process.env.JWT_ACCESS_SECRET?.trim() || (nodeEnv === 'production' ? '' : 'dev-insecure-change-me');
  if (!jwtAccessSecret) throw new Error('Missing required env: JWT_ACCESS_SECRET');
  if (nodeEnv === 'production' && jwtAccessSecret === 'dev-insecure-change-me') {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  const rateLimitBackendValue = process.env.RATE_LIMIT_BACKEND?.trim().toLowerCase() ?? (nodeEnv === 'production' ? 'redis' : 'memory');
  if (rateLimitBackendValue !== 'memory' && rateLimitBackendValue !== 'redis') {
    throw new Error(`Invalid RATE_LIMIT_BACKEND: ${rateLimitBackendValue}`);
  }
  const redisUrl = optionalUrl('REDIS_URL', 'redis://127.0.0.1:6379', ['redis:', 'rediss:']);
  const otelTracesExporter = optionalEnum('OTEL_TRACES_EXPORTER', 'none', ['none', 'otlp'] as const);
  const otelExporterOtlpEndpoint = optionalHttpEndpoint('OTEL_EXPORTER_OTLP_ENDPOINT');
  const otelExporterOtlpTracesEndpoint = optionalHttpEndpoint('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT');
  if (otelTracesExporter === 'otlp' && !otelExporterOtlpEndpoint && !otelExporterOtlpTracesEndpoint) {
    throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT or OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is required when OTEL_TRACES_EXPORTER=otlp');
  }
  cached = {
    nodeEnv,
    port: optionalPositiveInt('API_PORT', 3001, 65535),
    databaseUrl,
    jwtAccessSecret,
    jwtIssuer: process.env.JWT_ISSUER?.trim() || 'adverse-api',
    jwtAudience: process.env.JWT_AUDIENCE?.trim() || 'adverse-control-center',
    agentsEnabled: process.env.AGENTS_ENABLED?.trim()?.toLowerCase() === 'true',
    agentActivationRequireEvaluation: optionalBoolean('AGENT_ACTIVATION_REQUIRE_EVALUATION', true),
    agentActivationMinScore: optionalScore('AGENT_ACTIVATION_MIN_SCORE', 0),
    corsOrigins: optionalOrigins(),
    trustProxy: optionalBoolean('TRUST_PROXY', nodeEnv === 'production'),
    rateLimitWindowMs: optionalPositiveInt('RATE_LIMIT_WINDOW_MS', 60_000),
    rateLimitMax: optionalPositiveInt('RATE_LIMIT_MAX', 300),
    authRateLimitMax: optionalPositiveInt('AUTH_RATE_LIMIT_MAX', 30),
    rateLimitBackend: rateLimitBackendValue,
    redisUrl,
    idempotencyTtlSeconds: optionalPositiveInt('IDEMPOTENCY_TTL_SECONDS', 86_400),
    otelTracesExporter,
    otelExporterOtlpEndpoint,
    otelExporterOtlpTracesEndpoint,
    otelServiceName: process.env.OTEL_SERVICE_NAME?.trim() || 'adverse-api',
  };
  return cached;
}
