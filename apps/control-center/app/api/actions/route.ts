import { NextRequest, NextResponse } from 'next/server';
import { API_BASE } from '@/lib/api';
import { ACCESS_COOKIE, WORKSPACE_COOKIE } from '@/lib/session';

type ActionSpec = { method: string; path: string; body?: unknown };

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

function buildAction(form: FormData): ActionSpec | null {
  const action = field(form, 'action');
  const id = encodeURIComponent(field(form, 'id'));
  const reason = field(form, 'reason').trim();
  const status = field(form, 'status');
  if (!id && action !== 'approval-sweep') return null;

  switch (action) {
    case 'approval-approve':
      return { method: 'POST', path: `/agents/approvals/${id}/approve`, body: reason ? { reason } : {} };
    case 'approval-reject':
      return { method: 'POST', path: `/agents/approvals/${id}/reject`, body: reason ? { reason } : {} };
    case 'approval-cancel':
      return { method: 'POST', path: `/agents/approvals/${id}/cancel`, body: reason ? { reason } : {} };
    case 'approval-execute':
      return { method: 'POST', path: `/agents/approvals/${id}/execute` };
    case 'approval-sweep':
      return { method: 'POST', path: '/agents/approvals-expire-sweep' };
    case 'run-cancel':
      return { method: 'POST', path: `/agent-runs/${id}/cancel` };
    case 'run-retry':
      return { method: 'POST', path: `/agent-runs/${id}/retry` };
    case 'workflow-cancel':
      return { method: 'POST', path: `/workflow-runs/${id}/cancel` };
    case 'workflow-resume':
      return { method: 'POST', path: `/workflow-runs/${id}/resume` };
    case 'memory-status':
      return ['active', 'archived'].includes(status) ? { method: 'POST', path: `/agent-memory/items/${id}/status`, body: { status } } : null;
    default:
      return null;
  }
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const action = buildAction(form);
  const back = field(form, 'back');
  const redirectTo = back.startsWith('/') && !back.startsWith('//') ? back : '/';
  const redirectWith = (key: string, value: string) => {
    const target = new URL(redirectTo, request.url);
    target.searchParams.set(key, value);
    return NextResponse.redirect(target);
  };
  const fail = (error: string) => redirectWith('error', error);
  if (!action) return fail('unknown action');

  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const workspaceId = request.cookies.get(WORKSPACE_COOKIE)?.value;
  if (!token || !workspaceId) return fail('session');

  const headers: Record<string, string> = { accept: 'application/json', authorization: `Bearer ${token}` };
  if (action.body !== undefined) headers['content-type'] = 'application/json';
  headers['x-workspace-id'] = workspaceId;
  const res = await fetch(`${API_BASE}${action.path}`, {
    method: action.method,
    headers,
    body: action.body === undefined ? undefined : JSON.stringify(action.body),
    cache: 'no-store',
  });
  if (!res.ok) return fail(`${action.path.replace(/^\//, '')}:${res.status}`);
  return redirectWith('ok', '1');
}
