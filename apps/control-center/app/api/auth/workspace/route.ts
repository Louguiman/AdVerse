import { NextRequest, NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { ACCESS_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE } from '@/lib/session';

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const workspaceId = typeof form.get('workspaceId') === 'string' ? String(form.get('workspaceId')) : '';
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const fail = () => NextResponse.redirect(new URL('/?error=workspace', request.url));
  if (!workspaceId || !accessToken) return fail();

  const res = await fetch(`${API_BASE}/auth/switch-workspace`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ workspaceId }),
    cache: 'no-store',
  });
  if (!res.ok) return fail();
  const switched = (await res.json()) as { accessToken?: string; workspace?: { name?: string } };
  if (!switched.accessToken) return fail();

  const response = NextResponse.redirect(new URL('/', request.url));
  const options = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };
  response.cookies.set(ACCESS_COOKIE, switched.accessToken, { ...options, maxAge: 60 * 60 });
  response.cookies.set(WORKSPACE_COOKIE, workspaceId, { ...options, maxAge: 60 * 60 * 24 * 7 });
  response.cookies.set(WORKSPACE_LABEL_COOKIE, encodeURIComponent(switched.workspace?.name ?? workspaceId), { ...options, maxAge: 60 * 60 * 24 * 7 });
  return response;
}
