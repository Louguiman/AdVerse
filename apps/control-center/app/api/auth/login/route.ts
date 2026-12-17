import { NextRequest, NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE } from '@/lib/session';

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

async function postJson(path: string, body: unknown, token?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${API_BASE}${path}`, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store' });
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const email = field(form, 'email').trim();
  const password = field(form, 'password');
  const fail = (error: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error)}`, request.url));

  if (!email || !password) return fail('credentials');
  const loginRes = await postJson('/auth/login', { email, password });
  if (!loginRes.ok) return fail('credentials');
  const login = (await loginRes.json()) as { accessToken?: string; refreshToken?: string };
  if (!login.accessToken) return fail('tokens');

  const meRes = await fetch(`${API_BASE}/auth/me`, {
    headers: { authorization: `Bearer ${login.accessToken}`, accept: 'application/json' },
    cache: 'no-store',
  });
  if (!meRes.ok) return fail('memberships');
  const me = (await meRes.json()) as { memberships?: Array<{ workspaceId?: string; workspaceName?: string }> };
  const membership = (me.memberships ?? []).find((row) => Boolean(row.workspaceId));
  if (!membership?.workspaceId) return fail('workspace');

  const switchRes = await postJson('/auth/switch-workspace', { workspaceId: membership.workspaceId }, login.accessToken);
  if (!switchRes.ok) return fail('workspace');
  const switched = (await switchRes.json()) as { accessToken?: string };
  if (!switched.accessToken) return fail('tokens');

  const response = NextResponse.redirect(new URL('/', request.url));
  const options = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };
  response.cookies.set(ACCESS_COOKIE, switched.accessToken, { ...options, maxAge: 60 * 60 });
  if (login.refreshToken) response.cookies.set(REFRESH_COOKIE, login.refreshToken, { ...options, maxAge: 60 * 60 * 24 * 7 });
  response.cookies.set(WORKSPACE_COOKIE, membership.workspaceId, { ...options, maxAge: 60 * 60 * 24 * 7 });
  response.cookies.set(WORKSPACE_LABEL_COOKIE, encodeURIComponent(membership.workspaceName ?? membership.workspaceId), { ...options, maxAge: 60 * 60 * 24 * 7 });
  return response;
}
