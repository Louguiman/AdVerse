import Link from 'next/link';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import { array, compact, idOf, record, text, titleOf } from '@/lib/view';

type SearchParams = Record<string, string | string[] | undefined>;
type Membership = { workspaceId: string; workspaceName: string; workspaceSlug: string; role: string };

function resultError(result: { ok: false; error: string }): string {
  return result.error;
}

export default async function HomePage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [me, usage, agents, runs, workflowRuns, approvals] = await Promise.all([
    safeApiFetch<{ user?: unknown; memberships?: Membership[] }>('/auth/me'),
    safeApiFetch<Record<string, unknown>>('/agent-ops/usage'),
    safeApiFetch<unknown[]>('/agents'),
    safeApiFetch<unknown[]>('/agent-runs'),
    safeApiFetch<unknown[]>('/workflow-runs'),
    safeApiFetch<unknown[]>('/agents/approvals?status=pending'),
  ]);

  const memberships = me.ok ? me.value.memberships ?? [] : [];
  const pendingApprovals = approvals.ok ? approvals.value : [];

  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Overview</h1>
      <div className="grid">
        <Panel title="Agents" description="Registered agent definitions">
          {agents.ok ? <div className="panel-body"><strong>{agents.value.length}</strong> definitions</div> : <div className="empty">{resultError(agents)}</div>}
        </Panel>
        <Panel title="Agent runs" description="Workspace-wide run history">
          {runs.ok ? <div className="panel-body"><strong>{runs.value.length}</strong> runs</div> : <div className="empty">{resultError(runs)}</div>}
        </Panel>
        <Panel title="Workflow runs" description="LangGraph workflow history">
          {workflowRuns.ok ? <div className="panel-body"><strong>{workflowRuns.value.length}</strong> runs</div> : <div className="empty">{resultError(workflowRuns)}</div>}
        </Panel>
        <Panel title="Pending approvals" description="Actions awaiting human decision">
          {approvals.ok ? <div className="panel-body"><strong>{pendingApprovals.length}</strong> pending</div> : <div className="empty">{resultError(approvals)}</div>}
        </Panel>
      </div>
      <Panel title="Daily usage" description="Agent Ops spend summary">
        {usage.ok ? (
          <div className="panel-body">
            <div className="row"><div className="row-main"><div className="row-title">Total micros USD</div><div className="row-meta">{text(record(usage.value).totalMicrosUsd)}</div></div></div>
            <div className="row"><div className="row-main"><div className="row-title">UTC day start</div><div className="row-meta">{text(record(usage.value).dayStart ?? record(usage.value).utcDayStart)}</div></div></div>
          </div>
        ) : <div className="empty">{resultError(usage)}</div>}
      </Panel>
      <Panel title="Pending approval queue" description="Open the Approval Inbox to decide exact bound actions">
        {approvals.ok && pendingApprovals.length > 0 ? (
          pendingApprovals.slice(0, 10).map((approval) => (
            <div className="row" key={idOf(approval)}>
              <div className="row-main">
                <div className="row-title">{titleOf(approval)} · {compact(record(approval).actionType)}</div>
                <div className="row-meta">{idOf(approval)} · {compact(record(approval).expiresAt)}</div>
              </div>
              <Link href="/approvals">Open inbox</Link>
            </div>
          ))
        ) : <div className="empty">No pending approvals.</div>}
      </Panel>
      <Panel title="Workspaces" description="Memberships visible to this identity">
        {memberships.length > 0 ? memberships.map((membership) => (
          <div className="row" key={membership.workspaceId}>
            <div className="row-main">
              <div className="row-title">{membership.workspaceName}</div>
              <div className="row-meta">{membership.workspaceSlug} · {membership.role}</div>
            </div>
          </div>
        )) : <div className="empty">No memberships returned.</div>}
      </Panel>
    </>
  );
}
