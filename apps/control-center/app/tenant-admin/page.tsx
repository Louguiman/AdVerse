import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';

export default async function TenantAdminPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [organizations, members, roles, invitations, plans, subscription, featureFlags, quotas, supportTickets, billingProviders, billingUsage, billingAccount, billingInvoices, billingDunning, developerApiKeys, developerWebhooks, developerDeliveries, complianceRetention, auditExport, complianceExports] = await Promise.all([
    safeApiFetch<unknown>('/tenant/organizations'),
    safeApiFetch<unknown>('/tenant/members'),
    safeApiFetch<unknown>('/tenant/roles'),
    safeApiFetch<unknown>('/tenant/invitations'),
    safeApiFetch<unknown>('/tenant/plans'),
    safeApiFetch<unknown>('/tenant/subscription'),
    safeApiFetch<unknown>('/tenant/feature-flags'),
    safeApiFetch<unknown>('/tenant/quotas'),
    safeApiFetch<unknown>('/tenant/support/tickets'),
    safeApiFetch<unknown>('/tenant/billing/providers'),
    safeApiFetch<unknown>('/tenant/billing/usage'),
    safeApiFetch<unknown>('/tenant/billing/account'),
    safeApiFetch<unknown>('/tenant/billing/invoices'),
    safeApiFetch<unknown>('/tenant/billing/dunning'),
    safeApiFetch<unknown>('/developer/api-keys'),
    safeApiFetch<unknown>('/developer/webhooks'),
    safeApiFetch<unknown>('/developer/webhook-deliveries'),
    safeApiFetch<unknown>('/tenant/compliance/retention'),
    safeApiFetch<unknown>('/tenant/compliance/audit-export?limit=10'),
    safeApiFetch<unknown>('/tenant/compliance/exports'),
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
      <Panel title="Billing providers" description="Eligible SaaS billing providers">
        {billingProviders.ok ? <JsonBlock value={billingProviders.value} /> : <div className="empty">{billingProviders.error}</div>}
      </Panel>
      <Panel title="Billing usage" description="Workspace usage limits shared with quota enforcement">
        {billingUsage.ok ? <JsonBlock value={billingUsage.value} /> : <div className="empty">{billingUsage.error}</div>}
      </Panel>
      <Panel title="Billing account" description="Workspace billing provider, currency, and status">
        {billingAccount.ok ? <JsonBlock value={billingAccount.value} /> : <div className="empty">{billingAccount.error}</div>}
      </Panel>
      <Panel title="Billing invoices" description="SaaS invoices for this workspace">
        {billingInvoices.ok ? <JsonBlock value={billingInvoices.value} /> : <div className="empty">{billingInvoices.error}</div>}
      </Panel>
      <Panel title="Billing dunning" description="Failed-payment retry states">
        {billingDunning.ok ? <JsonBlock value={billingDunning.value} /> : <div className="empty">{billingDunning.error}</div>}
      </Panel>
      <Panel title="Developer API keys" description="Scoped machine credentials for this workspace">
        {developerApiKeys.ok ? <JsonBlock value={developerApiKeys.value} /> : <div className="empty">{developerApiKeys.error}</div>}
      </Panel>
      <Panel title="Webhook endpoints" description="Signed outbound event destinations">
        {developerWebhooks.ok ? <JsonBlock value={developerWebhooks.value} /> : <div className="empty">{developerWebhooks.error}</div>}
      </Panel>
      <Panel title="Webhook deliveries" description="Outbound delivery attempts and retries">
        {developerDeliveries.ok ? <JsonBlock value={developerDeliveries.value} /> : <div className="empty">{developerDeliveries.error}</div>}
      </Panel>
      <Panel title="Retention policies" description="Workspace data retention controls">
        {complianceRetention.ok ? <JsonBlock value={complianceRetention.value} /> : <div className="empty">{complianceRetention.error}</div>}
      </Panel>
      <Panel title="Audit export" description="Recent workspace audit records (10)">
        {auditExport.ok ? <JsonBlock value={auditExport.value} /> : <div className="empty">{auditExport.error}</div>}
      </Panel>
      <Panel title="Data export requests" description="Queued and completed workspace exports">
        {complianceExports.ok ? <JsonBlock value={complianceExports.value} /> : <div className="empty">{complianceExports.error}</div>}
      </Panel>
    </>
  );
}
