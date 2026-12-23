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

function optionalCsv(name: string): string[] {
  const value = process.env[name]?.trim();
  if (!value) return [];
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function optionalPositiveInt(name: string, fallback: number): number {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`Invalid positive integer env ${name}: ${value}`);
  return parsed;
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
}

let cached: ApiEnv | null = null;

export function resetApiEnvCacheForTests(): void {
  cached = null;
}

export function getApiEnv(): ApiEnv {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const databaseUrl = required('DATABASE_URL');
  const jwtAccessSecret = process.env.JWT_ACCESS_SECRET?.trim() || (nodeEnv === 'production' ? '' : 'dev-insecure-change-me');
  if (!jwtAccessSecret) throw new Error('Missing required env: JWT_ACCESS_SECRET');
  if (nodeEnv === 'production' && jwtAccessSecret === 'dev-insecure-change-me') {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  const rateLimitBackendValue = process.env.RATE_LIMIT_BACKEND?.trim().toLowerCase() ?? (nodeEnv === 'production' ? 'redis' : 'memory');
  if (rateLimitBackendValue !== 'memory' && rateLimitBackendValue !== 'redis') {
    throw new Error(`Invalid RATE_LIMIT_BACKEND: ${rateLimitBackendValue}`);
  }
  const redisUrl = process.env.REDIS_URL?.trim() || 'redis://127.0.0.1:6379';
  cached = {
    nodeEnv,
    port: Number(process.env.API_PORT ?? 3001),
    databaseUrl,
    jwtAccessSecret,
    jwtIssuer: process.env.JWT_ISSUER ?? 'adverse-api',
    jwtAudience: process.env.JWT_AUDIENCE ?? 'adverse-control-center',
    agentsEnabled: process.env.AGENTS_ENABLED?.trim()?.toLowerCase() === 'true',
    agentActivationRequireEvaluation: optionalBoolean('AGENT_ACTIVATION_REQUIRE_EVALUATION', true),
    agentActivationMinScore: optionalScore('AGENT_ACTIVATION_MIN_SCORE', 0),
    corsOrigins: optionalCsv('CORS_ORIGINS'),
    trustProxy: optionalBoolean('TRUST_PROXY', nodeEnv === 'production'),
    rateLimitWindowMs: optionalPositiveInt('RATE_LIMIT_WINDOW_MS', 60_000),
    rateLimitMax: optionalPositiveInt('RATE_LIMIT_MAX', 300),
    authRateLimitMax: optionalPositiveInt('AUTH_RATE_LIMIT_MAX', 30),
    rateLimitBackend: rateLimitBackendValue,
    redisUrl,
    idempotencyTtlSeconds: optionalPositiveInt('IDEMPOTENCY_TTL_SECONDS', 86_400),
  };
  return cached;
}
