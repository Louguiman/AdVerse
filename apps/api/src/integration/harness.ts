import 'reflect-metadata';
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppDataSource, seedWorkspaceRoles } from '@adverse/database';
import { AppModule } from '../app.module';
import { hashPassword } from '../common/auth/password';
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
  const loginAccessToken = tokens.accessToken;
  const me = await req(base, '/api/v1/auth/me', { headers: { authorization: `Bearer ${loginAccessToken}` } });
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
  return { workspaceId, loginAccessToken, authz: { authorization: `Bearer ${accessToken}` } };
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

export async function createSeededWorkspace(base: string, roleKey: string, label: string) {
  const ds = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
  const suffix = randomUUID().slice(0, 8);
  const slugLabel = label.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const workspaceId = randomUUID();
  const userId = randomUUID();
  const email = `${slugLabel}-${suffix}@example.com`;
  const password = 'ChangeMe123!';
  await ds.query(`INSERT INTO workspaces (id,name,slug,type) VALUES ($1,$2,$3,'internal')`, [workspaceId, label, `${slugLabel}-${suffix}`]);
  await ds.transaction(async (manager) => {
    await manager.query(`SELECT set_config('app.workspace_id',$1,true)`, [workspaceId]);
    await seedWorkspaceRoles(manager, workspaceId);
  });
  await ds.query(`INSERT INTO users (id,email,full_name,status,email_verified_at) VALUES ($1,$2,$3,'active',now())`, [userId, email, label]);
  await ds.query(`INSERT INTO auth_identities (user_id,provider,provider_subject,password_hash) VALUES ($1,'password',$2,$3)`, [userId, email, hashPassword(password)]);
  const roleRows = (await ds.query(`SELECT id FROM workspace_roles WHERE workspace_id=$1 AND key=$2 LIMIT 1`, [workspaceId, roleKey])) as Array<{ id: string }>;
  if (!roleRows[0]) throw new Error(`Workspace role missing: ${roleKey}`);
  await ds.query(`INSERT INTO workspace_members (workspace_id,user_id,role_id,status) VALUES ($1,$2,$3,'active')`, [workspaceId, userId, roleRows[0].id]);
  const login = await req(base, '/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (login.status !== 201) throw new Error(`Seeded login failed: ${login.status}`);
  const token = (login.body as { accessToken: string }).accessToken;
  const authz = await switchWorkspace(base, token, workspaceId);
  return { workspaceId, email, password, token, authz };
}
