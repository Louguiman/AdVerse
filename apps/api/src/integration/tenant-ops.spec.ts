import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AppDataSource, withWorkspaceContext } from '@adverse/database';
import { handleTenantOutboxEvent } from '../../../worker/src/tenant';
import { handleBillingOutboxEvent } from '../../../worker/src/billing';
import { handleDeveloperOutboxEvent } from '../../../worker/src/developer';
import { handleComplianceOutboxEvent } from '../../../worker/src/compliance';
import { AdverseClient, signWebhookPayload, verifyWebhookSignature } from '../../../../packages/integration-sdk/src';
import { hashPassword } from '../common/auth/password';
import { bootstrapOwner, createSeededWorkspace, req, startIntegrationApp } from './harness';

async function main() {
  const { base, close } = await startIntegrationApp();
  const appDs = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
  try {
    const owner = await bootstrapOwner(base);
    const loginBody = { accessToken: owner.loginAccessToken };
    const workspaceId = owner.workspaceId;
    const other = await createSeededWorkspace(base, 'owner', 'Tenant Other');
    const login2Body = { accessToken: other.token };
    const authz2 = other.authz;
    const password2 = other.password;
    const analyst = await createSeededWorkspace(base, 'analyst', 'Tenant Analyst');
    const analystAuthz = analyst.authz;
    const tenantSuffix = Date.now();
    const tenantUserHeader = { authorization: `Bearer ${loginBody.accessToken}` };
    const organization = await req(base, '/api/v1/tenant/organizations', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ key: `tenant-org-${tenantSuffix}`, name: 'Tenant Org', slug: `tenant-org-${tenantSuffix}` }),
    });
    assert.equal(organization.status, 201);
    const organizationBody = organization.body as { id: string; key: string };
    assert.equal(organizationBody.key, `tenant-org-${tenantSuffix}`);
    const organizations = await req(base, '/api/v1/tenant/organizations', { headers: tenantUserHeader });
    assert.equal(organizations.status, 200);
    assert.ok((organizations.body as Array<{ id: string }>).some((row) => row.id === organizationBody.id));
    const organizationMembers = await req(base, `/api/v1/tenant/organizations/${organizationBody.id}/members`, { headers: tenantUserHeader });
    assert.equal(organizationMembers.status, 200);
    assert.ok((organizationMembers.body as Array<{ role: string }>).some((row) => row.role === 'owner'));
    const organizationCross = await req(base, `/api/v1/tenant/organizations/${organizationBody.id}/members`, {
      headers: { authorization: `Bearer ${login2Body.accessToken}` },
    });
    assert.equal(organizationCross.status, 404);

    const tenantWorkspace = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({
        name: 'Tenant Workspace',
        slug: `tenant-ws-${tenantSuffix}`,
        organizationId: organizationBody.id,
      }),
    });
    assert.equal(tenantWorkspace.status, 201);
    const tenantWorkspaceBody = tenantWorkspace.body as {
      workspace: { id: string; organizationId: string };
      role: string;
      subscription: { plan: string };
    };
    assert.equal(tenantWorkspaceBody.role, 'owner');
    assert.equal(tenantWorkspaceBody.subscription.plan, 'starter');
    assert.equal(tenantWorkspaceBody.workspace.organizationId, organizationBody.id);
    const organizationWorkspaces = await req(base, `/api/v1/tenant/organizations/${organizationBody.id}/workspaces`, { headers: tenantUserHeader });
    assert.equal((organizationWorkspaces.body as Array<{ id: string }>).some((row) => row.id === tenantWorkspaceBody.workspace.id), true);

    const switchedTenant = await req(base, '/api/v1/auth/switch-workspace', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ workspaceId: tenantWorkspaceBody.workspace.id }),
    });
    assert.equal(switchedTenant.status, 201);
    const tenantAuthz = { authorization: `Bearer ${(switchedTenant.body as { accessToken: string }).accessToken}` };
    const tenantMembers = await req(base, '/api/v1/tenant/members', { headers: tenantAuthz });
    assert.equal(tenantMembers.status, 200);
    assert.ok((tenantMembers.body as Array<{ role: string }>).some((row) => row.role === 'owner'));

    const customRole = await req(base, '/api/v1/tenant/roles', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ key: `reviewer-${tenantSuffix}`, name: 'Reviewer', permissions: ['workspace.read'] }),
    });
    assert.equal(customRole.status, 201);
    const customRoleBody = customRole.body as { id: string; key: string; permissions: string[] };
    assert.deepEqual(customRoleBody.permissions, ['workspace.read']);
    const updatedRole = await req(base, `/api/v1/tenant/roles/${customRoleBody.id}`, {
      method: 'PATCH',
      headers: tenantAuthz,
      body: JSON.stringify({ name: 'Reviewer Updated' }),
    });
    assert.equal(updatedRole.status, 200);
    assert.equal((updatedRole.body as { name: string }).name, 'Reviewer Updated');
    assert.equal((await req(base, '/api/v1/tenant/invitations', { method: 'POST', headers: analystAuthz, body: JSON.stringify({}) })).status, 403);

    const inviteEmail = `tenant-invitee-${tenantSuffix}@example.com`;
    const invite = await req(base, '/api/v1/tenant/invitations', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ email: inviteEmail, roleId: customRoleBody.id, expiresInDays: 2 }),
    });
    assert.equal(invite.status, 201);
    const inviteBody = invite.body as { id: string; token: string; status: string };
    assert.equal(inviteBody.status, 'pending');
    assert.ok(inviteBody.token.length >= 32);
    const duplicateInvite = await req(base, '/api/v1/tenant/invitations', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ email: inviteEmail, roleId: customRoleBody.id }),
    });
    assert.equal(duplicateInvite.status, 409);
    const invitationList = await req(base, '/api/v1/tenant/invitations', { headers: tenantAuthz });
    assert.ok((invitationList.body as Array<{ id: string }>).some((row) => row.id === inviteBody.id));

    const inviteeId = randomUUID();
    await appDs.query(`INSERT INTO users (id,email,full_name,status,email_verified_at) VALUES ($1,$2,$3,'active',now())`, [inviteeId, inviteEmail, 'Tenant Invitee']);
    await appDs.query(`INSERT INTO auth_identities (user_id,provider,provider_subject,password_hash) VALUES ($1,'password',$2,$3)`, [inviteeId, inviteEmail, hashPassword(password2)]);
    const inviteeLogin = await req(base, '/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: inviteEmail, password: password2 }),
    });
    assert.equal(inviteeLogin.status, 201);
    const inviteeHeader = { authorization: `Bearer ${(inviteeLogin.body as { accessToken: string }).accessToken}` };
    const acceptBadToken = await req(base, '/api/v1/tenant/invitations/accept', {
      method: 'POST',
      headers: inviteeHeader,
      body: JSON.stringify({ workspaceId: tenantWorkspaceBody.workspace.id, invitationId: inviteBody.id, token: 'invalid-invitation-token-0000000000000000' }),
    });
    assert.equal(acceptBadToken.status, 403);
    const accepted = await req(base, '/api/v1/tenant/invitations/accept', {
      method: 'POST',
      headers: inviteeHeader,
      body: JSON.stringify({ workspaceId: tenantWorkspaceBody.workspace.id, invitationId: inviteBody.id, token: inviteBody.token }),
    });
    assert.equal(accepted.status, 201);
    const membersAfterAccept = await req(base, '/api/v1/tenant/members', { headers: tenantAuthz });
    assert.ok((membersAfterAccept.body as Array<{ email: string; role: string }>).some((row) => row.email === inviteEmail && row.role === customRoleBody.key));
    const acceptedAgain = await req(base, '/api/v1/tenant/invitations/accept', {
      method: 'POST',
      headers: inviteeHeader,
      body: JSON.stringify({ workspaceId: tenantWorkspaceBody.workspace.id, invitationId: inviteBody.id, token: inviteBody.token }),
    });
    assert.equal(acceptedAgain.status, 409);

    const orgMember = await req(base, `/api/v1/tenant/organizations/${organizationBody.id}/members`, {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ email: inviteEmail, role: 'member' }),
    });
    assert.equal(orgMember.status, 201);
    const organizationMembersAfter = await req(base, `/api/v1/tenant/organizations/${organizationBody.id}/members`, { headers: tenantUserHeader });
    assert.ok((organizationMembersAfter.body as Array<{ email: string }>).some((row) => row.email === inviteEmail));

    const workspaceUpdate = await req(base, '/api/v1/tenant/workspace', {
      method: 'PATCH',
      headers: tenantAuthz,
      body: JSON.stringify({ name: 'Tenant Workspace Updated' }),
    });
    assert.equal(workspaceUpdate.status, 200);
    assert.equal((workspaceUpdate.body as { name: string }).name, 'Tenant Workspace Updated');

    const plans = await req(base, '/api/v1/tenant/plans', { headers: tenantAuthz });
    assert.equal(plans.status, 200);
    const planKeys = (plans.body as Array<{ key: string }>).map((row) => row.key);
    assert.ok(planKeys.includes('starter') && planKeys.includes('growth') && planKeys.includes('scale'));
    const subscription = await req(base, '/api/v1/tenant/subscription', { headers: tenantAuthz });
    assert.equal(subscription.status, 200);
    assert.equal((subscription.body as { plan: { key: string } }).plan.key, 'starter');
    const planSwitch = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal(planSwitch.status, 201);
    assert.equal((planSwitch.body as { planKey: string }).planKey, 'growth');
    const planSwitchAgain = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal((planSwitchAgain.body as { deduped: boolean }).deduped, true);
    const subscriptionAfter = await req(base, '/api/v1/tenant/subscription', { headers: tenantAuthz });
    assert.equal((subscriptionAfter.body as { plan: { key: string } }).plan.key, 'growth');
    const entitlement = await req(base, '/api/v1/tenant/plans/growth/entitlements', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ key: 'max_members', value: '2' }),
    });
    assert.equal(entitlement.status, 201);
    assert.equal((entitlement.body as { value: string }).value, '2');
    const memberOverQuota = await req(base, '/api/v1/tenant/invitations', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ email: `over-quota-${tenantSuffix}@example.com`, roleId: customRoleBody.id }),
    });
    assert.equal(memberOverQuota.status, 429);

    const flag = await req(base, '/api/v1/tenant/feature-flags', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ key: `beta-console-${tenantSuffix}`, enabled: true, rollout: '1.0000' }),
    });
    assert.equal(flag.status, 201);
    const flagBody = flag.body as { id: string; key: string };
    const flags = await req(base, '/api/v1/tenant/feature-flags', { headers: tenantAuthz });
    assert.ok((flags.body as Array<{ id: string }>).some((row) => row.id === flagBody.id));
    const flagEvaluation = await req(base, `/api/v1/tenant/feature-flags/${flagBody.key}/evaluate`, { headers: tenantAuthz });
    assert.equal(flagEvaluation.status, 200);
    assert.equal((flagEvaluation.body as { enabled: boolean }).enabled, true);
    const flagUpdate = await req(base, `/api/v1/tenant/feature-flags/${flagBody.id}`, {
      method: 'PATCH',
      headers: tenantAuthz,
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(flagUpdate.status, 200);
    const flagEvaluationAfter = await req(base, `/api/v1/tenant/feature-flags/${flagBody.key}/evaluate`, { headers: tenantAuthz });
    assert.equal((flagEvaluationAfter.body as { enabled: boolean }).enabled, false);
    const quotas = await req(base, '/api/v1/tenant/quotas', { headers: tenantAuthz });
    assert.equal(quotas.status, 200);
    assert.ok((quotas.body as Array<{ resourceKey: string }>).some((row) => row.resourceKey === 'api.requests'));

    const supportTicket = await req(base, '/api/v1/tenant/support/tickets', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ key: `support-${tenantSuffix}`, subject: 'Onboarding question', priority: 'high' }),
    });
    assert.equal(supportTicket.status, 201);
    const supportTicketBody = supportTicket.body as { id: string; key: string; status: string };
    assert.equal(supportTicketBody.status, 'open');
    const supportTickets = await req(base, '/api/v1/tenant/support/tickets', { headers: tenantAuthz });
    assert.ok((supportTickets.body as Array<{ id: string }>).some((row) => row.id === supportTicketBody.id));
    const supportDetail = await req(base, `/api/v1/tenant/support/tickets/${supportTicketBody.id}`, { headers: tenantAuthz });
    assert.equal((supportDetail.body as { messages: unknown[] }).messages.length, 0);
    const supportMessage = await req(base, `/api/v1/tenant/support/tickets/${supportTicketBody.id}/messages`, {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ body: 'Following up on onboarding', internal: true }),
    });
    assert.equal(supportMessage.status, 201);
    const supportDetailAfter = await req(base, `/api/v1/tenant/support/tickets/${supportTicketBody.id}`, { headers: tenantAuthz });
    assert.equal((supportDetailAfter.body as { messages: Array<{ internal: boolean }> }).messages[0].internal, true);
    const supportUpdate = await req(base, `/api/v1/tenant/support/tickets/${supportTicketBody.id}`, {
      method: 'PATCH',
      headers: tenantAuthz,
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(supportUpdate.status, 200);
    assert.equal((supportUpdate.body as { status: string }).status, 'resolved');
    const resolvedTickets = await req(base, '/api/v1/tenant/support/tickets?status=resolved', { headers: tenantAuthz });
    assert.ok((resolvedTickets.body as Array<{ id: string }>).some((row) => row.id === supportTicketBody.id));
    const supportOutboxRows = (await appDs.query(`SELECT event_type FROM outbox_events WHERE aggregate_type='support_ticket' AND aggregate_id=$1 ORDER BY created_at ASC`, [supportTicketBody.id])) as Array<{ event_type: string }>;
    assert.deepEqual(supportOutboxRows.map((row) => row.event_type), ['tenant.support_ticket.created', 'tenant.support_ticket.message_added', 'tenant.support_ticket.status_changed']);
    for (const eventType of [
      'tenant.workspace.created',
      'tenant.invitation.accepted',
      'tenant.subscription.changed',
      'tenant.support_ticket.created',
      'tenant.support_ticket.message_added',
      'tenant.support_ticket.status_changed',
    ]) {
      const result = await handleTenantOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }

    const billingProviders = await req(base, '/api/v1/tenant/billing/providers', { headers: tenantAuthz });
    assert.equal(billingProviders.status, 200);
    assert.ok((billingProviders.body as Array<{ providerKey: string; eligible: boolean }>).some((row) => row.providerKey === 'manual' && row.eligible));
    assert.equal((await req(base, '/api/v1/tenant/billing/account', { headers: tenantAuthz })).body, null);
    const billingAccount = await req(base, '/api/v1/tenant/billing/account', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ providerKey: 'manual', billingEmail: inviteEmail, currency: 'USD' }),
    });
    assert.equal(billingAccount.status, 201);
    assert.equal((billingAccount.body as { providerKey: string; currency: string }).providerKey, 'manual');
    assert.equal((billingAccount.body as { providerKey: string; currency: string }).currency, 'USD');
    const billingUsage = await req(base, '/api/v1/tenant/billing/usage', { headers: tenantAuthz });
    assert.equal(billingUsage.status, 200);
    assert.ok((billingUsage.body as Array<{ resourceKey: string }>).some((row) => row.resourceKey === 'api.requests'));
    assert.equal((await req(base, '/api/v1/tenant/billing/account', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ providerKey: 'stripe' }),
    })).status, 400);

    const invoiceNumber = `INV-${tenantSuffix}`;
    const invoice = await req(base, '/api/v1/tenant/billing/invoices', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({
        number: invoiceNumber,
        taxAmount: '1.500000',
        planKey: 'growth',
        lines: [
          { description: 'Seats', quantity: 2, unitAmount: '10.500000' },
          { description: 'Usage', quantity: 1, unitAmount: '5.000000' },
        ],
      }),
    });
    assert.equal(invoice.status, 201);
    const invoiceBody = invoice.body as { id: string; status: string; subtotal: string; tax: string; total: string; amountDue: string };
    assert.equal(invoiceBody.status, 'draft');
    assert.equal(invoiceBody.subtotal, '26.000000');
    assert.equal(invoiceBody.tax, '1.500000');
    assert.equal(invoiceBody.total, '27.500000');
    assert.equal(invoiceBody.amountDue, '27.500000');
    const finalized = await req(base, `/api/v1/tenant/billing/invoices/${invoiceBody.id}/finalize`, { method: 'POST', headers: tenantAuthz });
    assert.equal(finalized.status, 201);
    assert.equal((finalized.body as { status: string }).status, 'open');
    assert.ok((finalized.body as { providerInvoiceId: string | null }).providerInvoiceId);
    const paid = await req(base, `/api/v1/tenant/billing/invoices/${invoiceBody.id}/pay`, { method: 'POST', headers: tenantAuthz });
    assert.equal(paid.status, 201);
    assert.equal((paid.body as { invoice: { status: string; amountDue: string } }).invoice.status, 'paid');
    assert.equal((paid.body as { invoice: { status: string; amountDue: string } }).invoice.amountDue, '0.000000');
    assert.equal((await req(base, `/api/v1/tenant/billing/invoices/${invoiceBody.id}/pay`, { method: 'POST', headers: tenantAuthz })).status, 409);

    const failedInvoice = await req(base, '/api/v1/tenant/billing/invoices', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ number: `${invoiceNumber}-2`, lines: [{ description: 'Retry', quantity: 1, unitAmount: '3.000000' }] }),
    });
    assert.equal(failedInvoice.status, 201);
    const failedInvoiceId = (failedInvoice.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/tenant/billing/invoices/${failedInvoiceId}/finalize`, { method: 'POST', headers: tenantAuthz })).status, 201);
    const paymentFailed = await req(base, `/api/v1/tenant/billing/invoices/${failedInvoiceId}/payment-failed`, {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ failureCode: 'card_declined', failureMessage: 'Card declined' }),
    });
    assert.equal(paymentFailed.status, 201);
    assert.equal((paymentFailed.body as { dunning: { status: string; stage: number } }).dunning.status, 'retrying');
    assert.equal((paymentFailed.body as { dunning: { status: string; stage: number } }).dunning.stage, 2);
    const dunning = await req(base, '/api/v1/tenant/billing/dunning', { headers: tenantAuthz });
    assert.ok((dunning.body as Array<{ invoiceId: string }>).some((row) => row.invoiceId === failedInvoiceId));
    const retried = await req(base, `/api/v1/tenant/billing/invoices/${failedInvoiceId}/retry`, { method: 'POST', headers: tenantAuthz });
    assert.equal(retried.status, 201);
    assert.equal((retried.body as { invoice: { status: string } }).invoice.status, 'paid');
    assert.equal((retried.body as { dunning: { status: string } }).dunning.status, 'resolved');

    const voidInvoice = await req(base, '/api/v1/tenant/billing/invoices', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ number: `${invoiceNumber}-3`, lines: [{ description: 'Void me', quantity: 1, unitAmount: '1.000000' }] }),
    });
    assert.equal(voidInvoice.status, 201);
    const voidInvoiceId = (voidInvoice.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/tenant/billing/invoices/${voidInvoiceId}/finalize`, { method: 'POST', headers: tenantAuthz })).status, 201);
    const voided = await req(base, `/api/v1/tenant/billing/invoices/${voidInvoiceId}/void`, { method: 'PATCH', headers: tenantAuthz, body: JSON.stringify({ reason: 'duplicate' }) });
    assert.equal(voided.status, 200);
    assert.equal((voided.body as { status: string }).status, 'void');
    const billingOutbox = (await appDs.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND event_type LIKE 'billing.%' ORDER BY created_at ASC`, [tenantWorkspaceBody.workspace.id])) as Array<{ event_type: string }>;
    assert.deepEqual(billingOutbox.map((row) => row.event_type), [
      'billing.invoice.finalized',
      'billing.invoice.paid',
      'billing.invoice.finalized',
      'billing.payment.failed',
      'billing.dunning.retry_scheduled',
      'billing.invoice.paid',
      'billing.invoice.finalized',
      'billing.invoice.voided',
    ]);
    const emptyInvoices = await req(base, '/api/v1/tenant/billing/invoices?limit=10&offset=0', { headers: authz2 });
    assert.equal(emptyInvoices.status, 200);
    assert.equal((emptyInvoices.body as unknown[]).length, 0);
    assert.equal(emptyInvoices.headers.get('x-total-count'), '0');
    assert.equal(emptyInvoices.headers.get('x-has-more'), 'false');
    assert.equal((await req(base, '/api/v1/tenant/billing/invoices', { headers: analystAuthz })).status, 403);
    for (const eventType of [
      'billing.invoice.finalized',
      'billing.invoice.paid',
      'billing.invoice.voided',
      'billing.payment.failed',
      'billing.dunning.retry_scheduled',
      'billing.dunning.exhausted',
    ]) {
      const result = await handleBillingOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }

    const apiKey = await req(base, '/api/v1/developer/api-keys', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ name: 'Integration Key', scopes: ['members.manage'] }),
    });
    assert.equal(apiKey.status, 201);
    const apiKeyBody = apiKey.body as { id: string; token: string; keyPrefix: string; status: string; keyHash?: string };
    assert.match(apiKeyBody.token, /^adv_/);
    assert.equal(apiKeyBody.status, 'active');
    assert.equal(apiKeyBody.keyHash, undefined);
    const apiKeyList = await req(base, '/api/v1/developer/api-keys', { headers: tenantAuthz });
    const listedKey = (apiKeyList.body as Array<{ id: string; keyPrefix: string; keyHash?: string }>).find((row) => row.id === apiKeyBody.id);
    assert.ok(listedKey);
    assert.equal(listedKey.keyPrefix, apiKeyBody.keyPrefix);
    assert.equal(listedKey.keyHash, undefined);
    const developerMeta = await req(base, '/api/v1/developer/meta', { headers: tenantAuthz });
    assert.equal(developerMeta.status, 200);
    assert.equal((developerMeta.body as { apiVersion: string }).apiVersion, 'v1');
    const openapi = await req(base, '/api/v1/developer/openapi', { headers: tenantAuthz });
    assert.equal(openapi.status, 200);
    const openapiBody = openapi.body as { openapi: string; components: { securitySchemes: { apiKeyAuth: { name: string } } }; paths: Record<string, unknown> };
    assert.equal(openapiBody.openapi, '3.1.0');
    assert.equal(openapiBody.components.securitySchemes.apiKeyAuth.name, 'x-api-key');
    assert.ok(openapiBody.paths['/developer/api-keys']);
    const sdkCalls: Array<{ url: string; init: RequestInit }> = [];
    const sdk = new AdverseClient({
      baseUrl: 'http://adverse.test/api/v1',
      apiKey: 'adv_sdk_test',
      workspaceId: tenantWorkspaceBody.workspace.id,
      fetchImpl: async (url, init) => {
        sdkCalls.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      },
    });
    const sdkResult = await sdk.request<{ ok: boolean }>({ path: '/tenant/members' });
    assert.equal(sdkResult.ok, true);
    const sdkHeaders = sdkCalls[0].init.headers as Headers;
    assert.equal(sdkHeaders.get('x-api-key'), 'adv_sdk_test');
    assert.equal(sdkHeaders.get('x-workspace-id'), tenantWorkspaceBody.workspace.id);
    assert.equal(sdkCalls[0].url, 'http://adverse.test/api/v1/tenant/members');
    const apiKeyHeaders = { 'x-api-key': apiKeyBody.token };
    assert.equal((await req(base, '/api/v1/tenant/members', { headers: apiKeyHeaders })).status, 200);
    assert.equal((await req(base, '/api/v1/tenant/roles', {
      method: 'POST',
      headers: apiKeyHeaders,
      body: JSON.stringify({ key: `api-key-nope-${tenantSuffix}`, name: 'Nope', permissions: ['workspace.read'] }),
    })).status, 403);
    assert.equal((await req(base, '/api/v1/tenant/members', { headers: { ...apiKeyHeaders, 'x-workspace-id': workspaceId } })).status, 403);
    const apiKeyRow = (await appDs.query(`SELECT key_hash as "keyHash", last_used_at as "lastUsedAt" FROM api_keys WHERE id=$1`, [apiKeyBody.id])) as Array<{ keyHash: string; lastUsedAt: Date | null }>;
    assert.equal(apiKeyRow[0].keyHash.length, 64);
    assert.notEqual(apiKeyRow[0].keyHash, apiKeyBody.token);
    assert.ok(apiKeyRow[0].lastUsedAt);
    const revokedKey = await req(base, `/api/v1/developer/api-keys/${apiKeyBody.id}/revoke`, { method: 'POST', headers: tenantAuthz });
    assert.equal(revokedKey.status, 201);
    assert.equal((revokedKey.body as { status: string }).status, 'revoked');
    assert.equal((await req(base, '/api/v1/tenant/members', { headers: apiKeyHeaders })).status, 401);
    const developerOutbox = (await appDs.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='api_key' AND aggregate_id=$2 ORDER BY created_at ASC`, [tenantWorkspaceBody.workspace.id, apiKeyBody.id])) as Array<{ event_type: string }>;
    assert.deepEqual(developerOutbox.map((row) => row.event_type), ['developer.api_key.created', 'developer.api_key.revoked']);
    for (const eventType of ['developer.api_key.created', 'developer.api_key.revoked']) {
      const result = await handleDeveloperOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }

    process.env.DEVELOPER_WEBHOOK_SECRET_TEST = 'test-webhook-secret';
    process.env.WEBHOOK_ALLOW_PRIVATE_URLS = 'true';
    const receivedWebhooks: Array<{ headers: Record<string, string | string[] | undefined>; body: string }> = [];
    let failOnce = true;
    const webhookServer = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += chunk.toString(); });
      request.on('end', () => {
        receivedWebhooks.push({ headers: request.headers, body });
        const shouldFail = request.url === '/fail-once' && failOnce;
        if (shouldFail) failOnce = false;
        response.statusCode = shouldFail ? 500 : 204;
        response.end();
      });
    });
    await new Promise<void>((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
    webhookServer.unref();
    const webhookPort = (webhookServer.address() as AddressInfo).port;
    try {
      const webhookEndpoint = await req(base, '/api/v1/developer/webhooks', {
        method: 'POST',
        headers: tenantAuthz,
        body: JSON.stringify({
          name: `webhook-${tenantSuffix}`,
          url: `http://127.0.0.1:${webhookPort}/hook`,
          secretRef: 'env:DEVELOPER_WEBHOOK_SECRET_TEST',
          events: ['developer.webhook.test'],
        }),
      });
      assert.equal(webhookEndpoint.status, 201);
      const webhookEndpointId = (webhookEndpoint.body as { id: string }).id;
      const updatedWebhook = await req(base, `/api/v1/developer/webhooks/${webhookEndpointId}`, {
        method: 'PATCH',
        headers: tenantAuthz,
        body: JSON.stringify({ events: ['developer.webhook.test', 'developer.api_key.created'] }),
      });
      assert.equal(updatedWebhook.status, 200);
      const testDelivery = await req(base, `/api/v1/developer/webhooks/${webhookEndpointId}/test`, { method: 'POST', headers: tenantAuthz });
      assert.equal(testDelivery.status, 201);
      const deliveryId = (testDelivery.body as { id: string }).id;
      const deliveryResult = await handleDeveloperOutboxEvent({
        eventType: 'developer.webhook.delivery_requested',
        workspaceId: tenantWorkspaceBody.workspace.id,
        aggregateId: deliveryId,
        payload: { workspaceId: tenantWorkspaceBody.workspace.id, deliveryId },
      });
      assert.equal(deliveryResult.outcome, 'delivered');
      assert.equal(receivedWebhooks.length, 1);
      const timestamp = String(receivedWebhooks[0].headers['x-adverse-timestamp']);
      const signature = String(receivedWebhooks[0].headers['x-adverse-signature']);
      assert.equal(verifyWebhookSignature({ secret: 'test-webhook-secret', timestamp, body: receivedWebhooks[0].body, signature }), true);
      assert.equal(verifyWebhookSignature({ secret: 'wrong-secret', timestamp, body: receivedWebhooks[0].body, signature }), false);
      const staleTimestamp = String(Math.floor(Date.now() / 1000) - 3600);
      const staleSignature = `v1=${signWebhookPayload('test-webhook-secret', staleTimestamp, receivedWebhooks[0].body)}`;
      assert.equal(verifyWebhookSignature({ secret: 'test-webhook-secret', timestamp: staleTimestamp, body: receivedWebhooks[0].body, signature: staleSignature }), false);
      const deliveries = await req(base, `/api/v1/developer/webhook-deliveries?endpointId=${webhookEndpointId}`, { headers: tenantAuthz });
      assert.ok((deliveries.body as Array<{ id: string; status: string }>).some((row) => row.id === deliveryId && row.status === 'succeeded'));
      const redelivery = await req(base, `/api/v1/developer/webhook-deliveries/${deliveryId}/redeliver`, { method: 'POST', headers: tenantAuthz });
      assert.equal(redelivery.status, 201);
      assert.notEqual((redelivery.body as { id: string }).id, deliveryId);

      const retryEndpoint = await req(base, '/api/v1/developer/webhooks', {
        method: 'POST',
        headers: tenantAuthz,
        body: JSON.stringify({
          name: `retry-webhook-${tenantSuffix}`,
          url: `http://127.0.0.1:${webhookPort}/fail-once`,
          secretRef: 'env:DEVELOPER_WEBHOOK_SECRET_TEST',
          events: ['developer.webhook.test'],
        }),
      });
      assert.equal(retryEndpoint.status, 201);
      const retryEndpointId = (retryEndpoint.body as { id: string }).id;
      const retryTestDelivery = await req(base, `/api/v1/developer/webhooks/${retryEndpointId}/test`, { method: 'POST', headers: tenantAuthz });
      assert.equal(retryTestDelivery.status, 201);
      const retryDeliveryId = (retryTestDelivery.body as { id: string }).id;
      const retryEvent = {
        eventType: 'developer.webhook.delivery_requested',
        workspaceId: tenantWorkspaceBody.workspace.id,
        aggregateId: retryDeliveryId,
        payload: { workspaceId: tenantWorkspaceBody.workspace.id, deliveryId: retryDeliveryId },
      };
      await assert.rejects(handleDeveloperOutboxEvent(retryEvent), /Webhook delivery failed/);
      const retryRow = (await appDs.query(`SELECT status, attempts FROM webhook_deliveries WHERE id=$1`, [retryDeliveryId])) as Array<{ status: string; attempts: number }>;
      assert.equal(retryRow[0].status, 'pending');
      assert.equal(retryRow[0].attempts, 1);
      const retriedDelivery = await handleDeveloperOutboxEvent(retryEvent);
      assert.equal(retriedDelivery.outcome, 'delivered');
    } finally {
      await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    }

    const retentionBefore = await req(base, '/api/v1/tenant/compliance/retention', { headers: tenantAuthz });
    assert.equal(retentionBefore.status, 200);
    const retentionUpsert = await req(base, '/api/v1/tenant/compliance/retention/audit_logs', {
      method: 'PUT',
      headers: tenantAuthz,
      body: JSON.stringify({ retentionDays: 30, action: 'delete' }),
    });
    assert.equal(retentionUpsert.status, 200);
    assert.equal((retentionUpsert.body as { retentionDays: number }).retentionDays, 30);
    const retentionAfter = await req(base, '/api/v1/tenant/compliance/retention', { headers: tenantAuthz });
    assert.ok((retentionAfter.body as Array<{ resourceType: string }>).some((row) => row.resourceType === 'audit_logs'));
    const oldAuditId = randomUUID();
    await withWorkspaceContext(appDs, { workspaceId: tenantWorkspaceBody.workspace.id }, async (manager) => {
      await manager.query(
        `INSERT INTO audit_logs (id, workspace_id, actor_id, action, resource_type, resource_id, metadata, ip_address, created_at)
         VALUES ($1, $2, NULL, 'compliance.test_old', 'test', NULL, '{}'::jsonb, NULL, now() - interval '90 days')`,
        [oldAuditId, tenantWorkspaceBody.workspace.id],
      );
    });
    const retentionDryRun = await req(base, '/api/v1/tenant/compliance/retention/apply', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(retentionDryRun.status, 201);
    const dryRunResults = (retentionDryRun.body as { results: Array<{ resourceType: string; affected: number }> }).results;
    assert.ok((dryRunResults.find((row) => row.resourceType === 'audit_logs')?.affected ?? 0) >= 1);
    assert.equal(((await appDs.query(`SELECT id FROM audit_logs WHERE id=$1`, [oldAuditId])) as unknown[]).length, 1);
    const retentionApply = await req(base, '/api/v1/tenant/compliance/retention/apply', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ dryRun: false }),
    });
    assert.equal(retentionApply.status, 201);
    const applyResults = (retentionApply.body as { results: Array<{ resourceType: string; affected: number }> }).results;
    assert.ok((applyResults.find((row) => row.resourceType === 'audit_logs')?.affected ?? 0) >= 1);
    assert.equal(((await appDs.query(`SELECT id FROM audit_logs WHERE id=$1`, [oldAuditId])) as unknown[]).length, 0);

    const auditExport = await req(base, '/api/v1/tenant/compliance/audit-export?limit=25', { headers: tenantAuthz });
    assert.equal(auditExport.status, 200);
    const auditExportBody = auditExport.body as { count: number; records: unknown[] };
    assert.ok(auditExportBody.count > 0);
    assert.equal(auditExportBody.records.length, auditExportBody.count);
    assert.ok(auditExportBody.count <= 25);
    assert.equal((await req(base, '/api/v1/tenant/compliance/audit-export?from=2026-01-02T00:00:00.000Z&to=2026-01-01T00:00:00.000Z', { headers: tenantAuthz })).status, 400);
    assert.equal((await req(base, '/api/v1/tenant/compliance/retention', { headers: analystAuthz })).status, 403);

    const exportRequest = await req(base, '/api/v1/tenant/compliance/exports', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ metadata: { source: 'integration' } }),
    });
    assert.equal(exportRequest.status, 201);
    const exportRequestBody = exportRequest.body as { id: string; status: string };
    assert.equal(exportRequestBody.status, 'requested');
    const exportList = await req(base, '/api/v1/tenant/compliance/exports', { headers: tenantAuthz });
    assert.ok((exportList.body as Array<{ id: string }>).some((row) => row.id === exportRequestBody.id));
    assert.equal((await req(base, `/api/v1/tenant/compliance/exports/${exportRequestBody.id}`, { headers: authz2 })).status, 404);
    const exportProcessed = await handleComplianceOutboxEvent({
      eventType: 'compliance.export_requested',
      workspaceId: tenantWorkspaceBody.workspace.id,
      aggregateId: exportRequestBody.id,
      payload: { workspaceId: tenantWorkspaceBody.workspace.id, exportId: exportRequestBody.id },
    });
    assert.equal(exportProcessed.outcome, 'completed');
    const exportDetail = await req(base, `/api/v1/tenant/compliance/exports/${exportRequestBody.id}`, { headers: tenantAuthz });
    assert.equal(exportDetail.status, 200);
    const exportDetailBody = exportDetail.body as { status: string; result: { workspaceId: string; tables: Record<string, { rows: Array<Record<string, unknown>> }> } };
    assert.equal(exportDetailBody.status, 'completed');
    assert.equal(exportDetailBody.result.workspaceId, tenantWorkspaceBody.workspace.id);
    const exportedKey = exportDetailBody.result.tables.api_keys.rows.find((row) => row.id === apiKeyBody.id);
    assert.ok(exportedKey);
    assert.equal(exportedKey.key_hash, '[redacted]');
    const exportProcessedAgain = await handleComplianceOutboxEvent({
      eventType: 'compliance.export_requested',
      workspaceId: tenantWorkspaceBody.workspace.id,
      aggregateId: exportRequestBody.id,
      payload: { workspaceId: tenantWorkspaceBody.workspace.id, exportId: exportRequestBody.id },
    });
    assert.equal(exportProcessedAgain.outcome, 'already_processed');
    const exportOutbox = (await appDs.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='data_export_request' AND aggregate_id=$2`, [tenantWorkspaceBody.workspace.id, exportRequestBody.id])) as Array<{ event_type: string }>;
    assert.deepEqual(exportOutbox.map((row) => row.event_type), ['compliance.export_requested']);

    const deleteWorkspace = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ name: 'Delete Workspace', slug: `delete-ws-${tenantSuffix}` }),
    });
    assert.equal(deleteWorkspace.status, 201);
    const deleteWorkspaceBody = deleteWorkspace.body as { workspace: { id: string; slug: string } };
    const switchedDelete = await req(base, '/api/v1/auth/switch-workspace', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ workspaceId: deleteWorkspaceBody.workspace.id }),
    });
    assert.equal(switchedDelete.status, 201);
    const deleteAuthz = { authorization: `Bearer ${(switchedDelete.body as { accessToken: string }).accessToken}` };
    const badDeletion = await req(base, '/api/v1/tenant/compliance/deletions', {
      method: 'POST',
      headers: deleteAuthz,
      body: JSON.stringify({ confirmWorkspaceSlug: 'wrong-slug' }),
    });
    assert.equal(badDeletion.status, 400);
    const deletion = await req(base, '/api/v1/tenant/compliance/deletions', {
      method: 'POST',
      headers: deleteAuthz,
      body: JSON.stringify({ confirmWorkspaceSlug: deleteWorkspaceBody.workspace.slug, reason: 'integration deletion drill' }),
    });
    assert.equal(deletion.status, 201);
    const deletionBody = deletion.body as { id: string; status: string };
    assert.equal(deletionBody.status, 'requested');
    const approvedDeletion = await req(base, `/api/v1/tenant/compliance/deletions/${deletionBody.id}/approve`, {
      method: 'POST',
      headers: deleteAuthz,
    });
    assert.equal(approvedDeletion.status, 201);
    assert.equal((approvedDeletion.body as { status: string }).status, 'approved');
    const deletionProcessed = await handleComplianceOutboxEvent({
      eventType: 'compliance.deletion_approved',
      workspaceId: deleteWorkspaceBody.workspace.id,
      aggregateId: deletionBody.id,
      payload: { workspaceId: deleteWorkspaceBody.workspace.id, deletionId: deletionBody.id },
    });
    assert.equal(deletionProcessed.outcome, 'completed');
    assert.ok(((deletionProcessed as { rowsDeleted?: number }).rowsDeleted ?? 0) > 0);
    assert.equal(((await appDs.query(`SELECT id FROM workspaces WHERE id=$1`, [deleteWorkspaceBody.workspace.id])) as unknown[]).length, 0);
    const deletionRow = (await appDs.query(`SELECT workspace_id as "workspaceId", status FROM data_deletion_requests WHERE id=$1`, [deletionBody.id]))[0] as { workspaceId: string | null; status: string };
    assert.equal(deletionRow.workspaceId, null);
    assert.equal(deletionRow.status, 'completed');
    const deletionReceipts = await req(base, '/api/v1/tenant/compliance/deletion-receipts', { headers: deleteAuthz });
    assert.equal(deletionReceipts.status, 200);
    assert.ok((deletionReceipts.body as Array<{ id: string }>).some((row) => row.id === deletionBody.id));

    const rlsRows = (await appDs.query(`
      SELECT c.relname AS table_name, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced, count(p.polname)::int AS policies
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policy p ON p.polrelid = c.oid
      WHERE n.nspname = 'public' AND c.relkind = 'r'
        AND EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
        )
      GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
      ORDER BY c.relname
    `)) as Array<{ table_name: string; enabled: boolean; forced: boolean; policies: number }>;
    assert.ok(rlsRows.some((row) => row.table_name === 'retention_policies'));
    for (const row of rlsRows) {
      assert.equal(row.enabled, true, row.table_name);
      assert.equal(row.forced, true, row.table_name);
      assert.ok(row.policies > 0, row.table_name);
    }

    const missingWorkspaceIndexes = (await appDs.query(`
      SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'typeorm_migrations'
        AND EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
        )
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.oid
            AND i.indkey[0] = (SELECT attnum FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'workspace_id')
        )
    `)) as Array<{ table_name: string }>;
    assert.deepEqual(missingWorkspaceIndexes, []);

    const unpairedWorkspaceForeignKeys = (await appDs.query(`
      SELECT fk.conname
      FROM pg_constraint fk
      JOIN pg_class c ON c.oid = fk.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_class r ON r.oid = fk.confrelid
      WHERE n.nspname = 'public' AND fk.contype = 'f'
        AND EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = 'public' AND col.table_name = r.relname AND col.column_name = 'workspace_id'
        )
        AND (
          array_position(fk.conkey, (SELECT attnum FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'workspace_id')) IS NULL
          OR array_position(fk.confkey, (SELECT attnum FROM pg_attribute a WHERE a.attrelid = r.oid AND a.attname = 'workspace_id')) IS NULL
        )
        AND NOT EXISTS (
          SELECT 1 FROM pg_constraint cfk
          WHERE cfk.conrelid = fk.conrelid AND cfk.confrelid = fk.confrelid AND cfk.contype = 'f'
            AND array_position(cfk.conkey, (SELECT attnum FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'workspace_id')) IS NOT NULL
            AND array_position(cfk.confkey, (SELECT attnum FROM pg_attribute a WHERE a.attrelid = r.oid AND a.attname = 'workspace_id')) IS NOT NULL
            AND fk.conkey[1] = ANY(cfk.conkey[2:])
            AND fk.confkey[1] = ANY(cfk.confkey[2:])
        )
    `)) as Array<{ conname: string }>;
    assert.deepEqual(unpairedWorkspaceForeignKeys, []);

    const resolverRows = (await appDs.query(`
      SELECT p.proname AS name, p.prosecdef AS security_definer,
        array_to_string(p.proconfig, ',') AS config,
        has_function_privilege('public', p.oid, 'EXECUTE') AS public_execute,
        has_function_privilege('adverse_app', p.oid, 'EXECUTE') AS app_execute
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname IN ('resolve_published_asset', 'resolve_affiliate_link')
      ORDER BY p.proname
    `)) as Array<{ name: string; security_definer: boolean; config: string; public_execute: boolean; app_execute: boolean }>;
    assert.equal(resolverRows.length, 2);
    for (const row of resolverRows) {
      assert.equal(row.security_definer, true, row.name);
      assert.ok(row.config.includes('search_path=public'), row.name);
      assert.equal(row.public_execute, false, row.name);
      assert.equal(row.app_execute, true, row.name);
    }

    const scaleEntitlement = await req(base, '/api/v1/tenant/plans/scale/entitlements', {
      method: 'POST',
      headers: tenantAuthz,
      body: JSON.stringify({ key: 'api_requests_per_minute', value: '2' }),
    });
    assert.equal(scaleEntitlement.status, 201);
    const rateLimitWorkspace = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ name: 'Rate Limit Workspace', slug: `rate-limit-ws-${tenantSuffix}` }),
    });
    assert.equal(rateLimitWorkspace.status, 201);
    const rateLimitWsId = (rateLimitWorkspace.body as { workspace: { id: string } }).workspace.id;
    const switchedRateLimit = await req(base, '/api/v1/auth/switch-workspace', {
      method: 'POST',
      headers: tenantUserHeader,
      body: JSON.stringify({ workspaceId: rateLimitWsId }),
    });
    assert.equal(switchedRateLimit.status, 201);
    const rateLimitAuthz = { authorization: `Bearer ${(switchedRateLimit.body as { accessToken: string }).accessToken}` };
    const rateLimitPlanSwitch = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: rateLimitAuthz,
      body: JSON.stringify({ planKey: 'scale' }),
    });
    assert.equal(rateLimitPlanSwitch.status, 201);
    assert.equal((await req(base, '/api/v1/tenant/quotas', { headers: rateLimitAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/tenant/plans', { headers: rateLimitAuthz })).status, 429);

    console.log('integration tenant-ops spec: OK');
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
