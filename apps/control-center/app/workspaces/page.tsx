import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { apiFetch, requireSession } from '@/lib/api';
import { text } from '@/lib/view';

type SearchParams = Record<string, string | string[] | undefined>;
type Membership = { workspaceId: string; workspaceName: string; workspaceSlug: string; role: string };

export default async function WorkspacesPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const me = await apiFetch<{ memberships?: Membership[] }>('/auth/me');
  const memberships = me.memberships ?? [];
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Workspaces</h1>
      <Panel title="Switch workspace" description="Control Center API calls are scoped to the selected workspace">
        {memberships.length > 0 ? memberships.map((membership) => (
          <div className="row" key={membership.workspaceId}>
            <div className="row-main">
              <div className="row-title">{membership.workspaceName}</div>
              <div className="row-meta">{membership.workspaceSlug} · {text(membership.role)}</div>
            </div>
            <form className="action-form" action="/api/auth/workspace" method="POST">
              <input type="hidden" name="workspaceId" value={membership.workspaceId} />
              <button type="submit">Switch</button>
            </form>
          </div>
        )) : <div className="empty">No active memberships.</div>}
      </Panel>
    </>
  );
}
