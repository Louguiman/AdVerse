function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`Missing required env: ${name}`);
  return value;
}

export interface ApiEnv {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtIssuer: string;
  jwtAudience: string;
  agentsEnabled: boolean;
}

let cached: ApiEnv | null = null;

export function getApiEnv(): ApiEnv {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const databaseUrl = required('DATABASE_URL');
  const jwtAccessSecret = process.env.JWT_ACCESS_SECRET?.trim() || (nodeEnv === 'production' ? '' : 'dev-insecure-change-me');
  if (!jwtAccessSecret) throw new Error('Missing required env: JWT_ACCESS_SECRET');
  if (nodeEnv === 'production' && jwtAccessSecret === 'dev-insecure-change-me') {
    throw new Error('JWT_ACCESS_SECRET must be set in production');
  }
  cached = {
    nodeEnv,
    port: Number(process.env.API_PORT ?? 3001),
    databaseUrl,
    jwtAccessSecret,
    jwtIssuer: process.env.JWT_ISSUER ?? 'adverse-api',
    jwtAudience: process.env.JWT_AUDIENCE ?? 'adverse-control-center',
    agentsEnabled: process.env.AGENTS_ENABLED?.trim()?.toLowerCase() === 'true',
  };
  return cached;
}
