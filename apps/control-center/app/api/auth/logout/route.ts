import { NextRequest, NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE } from '@/lib/session';

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    }).catch(() => undefined);
  }
  const response = NextResponse.redirect(new URL('/login', request.url));
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE]) response.cookies.delete(name);
  return response;
}
