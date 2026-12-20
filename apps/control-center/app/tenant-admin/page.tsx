import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';

export default async function TenantAdminPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [organizations, members, roles, invitations, plans, subscription, featureFlags, quotas, supportTickets] = await Promise.all([
    safeApiFetch<unknown>('/tenant/organizations'),
    safeApiFetch<unknown>('/tenant/members'),
    safeApiFetch<unknown>('/tenant/roles'),
    safeApiFetch<unknown>('/tenant/invitations'),
    safeApiFetch<unknown>('/tenant/plans'),
    safeApiFetch<unknown>('/tenant/subscription'),
    safeApiFetch<unknown>('/tenant/feature-flags'),
    safeApiFetch<unknown>('/tenant/quotas'),
    safeApiFetch<unknown>('/tenant/support/tickets'),
  ]);
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Tenant Admin</h1>
      <Panel title="Organizations" description="Organization registry and access context">
        {organizations.ok ? <JsonBlock value={organizations.value} /> : <div className="empty">{organizations.error}</div>}
      </Panel>
      <Panel title="Members" description="Workspace members and roles">
        {members.ok ? <JsonBlock value={members.value} /> : <div className="empty">{members.error}</div>}
      </Panel>
      <Panel title="Roles" description="Workspace custom and system roles">
        {roles.ok ? <JsonBlock value={roles.value} /> : <div className="empty">{roles.error}</div>}
      </Panel>
      <Panel title="Invitations" description="Pending and accepted workspace invitations">
        {invitations.ok ? <JsonBlock value={invitations.value} /> : <div className="empty">{invitations.error}</div>}
      </Panel>
      <Panel title="Plans" description="Active tenant plans and entitlements">
        {plans.ok ? <JsonBlock value={plans.value} /> : <div className="empty">{plans.error}</div>}
      </Panel>
      <Panel title="Subscription" description="Current workspace subscription state">
        {subscription.ok ? <JsonBlock value={subscription.value} /> : <div className="empty">{subscription.error}</div>}
      </Panel>
      <Panel title="Feature flags" description="Workspace feature flags and evaluation targets">
        {featureFlags.ok ? <JsonBlock value={featureFlags.value} /> : <div className="empty">{featureFlags.error}</div>}
      </Panel>
      <Panel title="Quotas" description="Workspace resource usage and limits">
        {quotas.ok ? <JsonBlock value={quotas.value} /> : <div className="empty">{quotas.error}</div>}
      </Panel>
      <Panel title="Support tickets" description="Support ticket queue and details">
        {supportTickets.ok ? <JsonBlock value={supportTickets.value} /> : <div className="empty">{supportTickets.error}</div>}
      </Panel>
    </>
  );
}
