import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE, readSession } from './session';

export const API_BASE = process.env.ADVERSE_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`API ${status}: ${body.slice(0, 240)}`);
    this.status = status;
    this.body = body;
  }
}

export function getSession() {
  return readSession(cookies());
}

export function requireSession() {
  const session = getSession();
  if (!session.accessToken) redirect('/login');
  if (!session.workspaceId) redirect('/login?error=workspace');
  return session;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = getSession();
  if (!session.accessToken) throw new ApiError(401, 'Not signed in');
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${session.accessToken}`);
  headers.set('accept', 'application/json');
  if (init.body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (session.workspaceId) headers.set('x-workspace-id', session.workspaceId);
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers, cache: 'no-store' });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type SafeResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

export async function safeApiFetch<T>(path: string, init: RequestInit = {}): Promise<SafeResult<T>> {
  try {
    return { ok: true, value: await apiFetch<T>(path, init) };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message, status: error.status };
    throw error;
  }
}

export function withQuery(path: string, params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

export { ACCESS_COOKIE, REFRESH_COOKIE, WORKSPACE_COOKIE, WORKSPACE_LABEL_COOKIE };
