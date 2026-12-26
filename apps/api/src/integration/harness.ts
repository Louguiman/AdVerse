import 'reflect-metadata';
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MetricsMiddleware } from '../common/middleware/metrics.middleware';
import { RequestContextMiddleware } from '../common/middleware/request-context.middleware';
import { TraceExportMiddleware } from '../common/tracing/trace-export.middleware';

export type TestResponse = {
  status: number;
  body: unknown;
  headers: Headers;
};

export async function req(base: string, path: string, init?: RequestInit): Promise<TestResponse> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
}

export async function startIntegrationApp() {
  process.env.AGENTS_ENABLED = 'true';
  process.env.RATE_LIMIT_MAX ??= '10000';
  process.env.AUTH_RATE_LIMIT_MAX ??= '10000';
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.use(new MetricsMiddleware().use.bind(new MetricsMiddleware()));
  app.use(new RequestContextMiddleware().use.bind(new RequestContextMiddleware()));
  app.use(new TraceExportMiddleware().use.bind(new TraceExportMiddleware()));
  app.use((_req: any, res: any, next: any) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));
  await app.listen(0);
  return { base: await app.getUrl(), close: () => app.close() };
}

export async function bootstrapOwner(base: string) {
  const boot = await req(base, '/api/v1/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify({
      email: 'admin@adverse.local',
      password: 'ChangeMe123!',
      fullName: 'ADVERSE Admin',
      workspaceName: 'ADVERSE Internal',
      workspaceSlug: 'adverse-internal',
    }),
  });
  if (boot.status !== 201 && boot.status !== 409) throw new Error(`Bootstrap failed: ${boot.status}`);
  const login = await req(base, '/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@adverse.local', password: 'ChangeMe123!' }),
  });
  if (login.status !== 201) throw new Error(`Login failed: ${login.status}`);
  const tokens = login.body as { accessToken: string };
  const me = await req(base, '/api/v1/auth/me', { headers: { authorization: `Bearer ${tokens.accessToken}` } });
  const workspaceId = (me.body as { memberships: Array<{ workspaceId: string; role: string }> }).memberships
    .find((membership) => membership.role === 'owner')?.workspaceId;
  if (!workspaceId) throw new Error('Owner membership missing');
  const switched = await req(base, '/api/v1/auth/switch-workspace', {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens.accessToken}` },
    body: JSON.stringify({ workspaceId }),
  });
  if (switched.status !== 201) throw new Error(`Workspace switch failed: ${switched.status}`);
  const accessToken = (switched.body as { accessToken: string }).accessToken;
  return { workspaceId, authz: { authorization: `Bearer ${accessToken}` } };
}

export async function switchWorkspace(base: string, token: string, workspaceId: string) {
  const switched = await req(base, '/api/v1/auth/switch-workspace', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ workspaceId }),
  });
  if (switched.status !== 201) throw new Error(`Workspace switch failed: ${switched.status}`);
  return { authorization: `Bearer ${(switched.body as { accessToken: string }).accessToken}` };
}
