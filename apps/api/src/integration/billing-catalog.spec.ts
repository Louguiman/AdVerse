import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource, withWorkspaceContext, WorkspaceQuotaCounter } from '@adverse/database';
import { bootstrapOwner, createSeededWorkspace, req, startIntegrationApp } from './harness';

async function main() {
  const { base, close } = await startIntegrationApp();
  const ds = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
  try {
    const owner = await bootstrapOwner(base);
    await withWorkspaceContext(ds, { workspaceId: owner.workspaceId }, (m) => m.getRepository(WorkspaceQuotaCounter).delete({ workspaceId: owner.workspaceId }));
    const authz = owner.authz;
    const other = await createSeededWorkspace(base, 'owner', 'BC Other');
    const authzB = other.authz;
    const analyst = await createSeededWorkspace(base, 'analyst', 'BC Analyst');
    const analystAuthz = analyst.authz;
    const suffix = randomUUID().slice(0, 8);
    const periodStart = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 30 * 24 * 3600_000).toISOString();

    assert.equal((await req(base, '/api/v1/billing/catalog/catalogs', { headers: authz })).status, 200);
    assert.equal((await req(base, '/api/v1/billing/catalog/catalogs', {
      method: 'POST', headers: analystAuthz, body: JSON.stringify({ catalogKind: 'saas_billing', key: `no-${suffix}`, name: 'No' }),
    })).status, 403);
    const saas = await req(base, '/api/v1/billing/catalog/catalogs', {
      method: 'POST', headers: authz, body: JSON.stringify({ catalogKind: 'saas_billing', key: `saas-${suffix}`, name: 'SaaS' }),
    });
    assert.equal(saas.status, 201);
    const saasId = (saas.body as { id: string }).id;
    const prop = await req(base, '/api/v1/billing/catalog/catalogs', {
      method: 'POST', headers: authz, body: JSON.stringify({ catalogKind: 'property_monetization', key: `prop-${suffix}`, name: 'Property' }),
    });
    assert.equal(prop.status, 201);
    const propId = (prop.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/billing/catalog/catalogs', {
      method: 'POST', headers: authz, body: JSON.stringify({ catalogKind: 'saas_billing', key: `saas-${suffix}`, name: 'Dup' }),
    })).status, 409);
    assert.equal(((await req(base, '/api/v1/billing/catalog/catalogs', { headers: authzB })).body as unknown[]).length, 0);
    assert.equal((await req(base, `/api/v1/billing/catalog/catalogs/${saasId}/status`, {
      method: 'POST', headers: authzB, body: JSON.stringify({ status: 'active' }),
    })).status, 404);
    assert.equal((await req(base, `/api/v1/billing/catalog/catalogs/${saasId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);

    const plan = await req(base, '/api/v1/billing/catalog/plans', {
      method: 'POST', headers: authz, body: JSON.stringify({ catalogId: saasId, key: `growth-${suffix}`, name: 'Growth' }),
    });
    assert.equal(plan.status, 201);
    const planId = (plan.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/billing/catalog/prices', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId, key: 'monthly', amount: '29.00', billingInterval: 'monthly' }),
    })).status, 400);
    assert.equal((await req(base, `/api/v1/billing/catalog/plans/${planId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);
    const price = await req(base, '/api/v1/billing/catalog/prices', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId, key: 'monthly', amount: '29.00', currency: 'USD', billingInterval: 'monthly' }),
    });
    assert.equal(price.status, 201);
    const priceId = (price.body as { id: string }).id;

    const account = await req(base, '/api/v1/tenant/billing/account', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: 'manual', billingEmail: `bc-${suffix}@example.com`, currency: 'USD' }),
    });
    assert.equal(account.status, 201);
    const accountId = (account.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/billing/catalog/subscriptions', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId, priceId }),
    })).status, 400);
    const sub = await req(base, '/api/v1/billing/catalog/subscriptions', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId, priceId, billingAccountId: accountId }),
    });
    assert.equal(sub.status, 201);
    const subId = (sub.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/billing/catalog/subscriptions/${subId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);
    assert.equal((await req(base, `/api/v1/billing/catalog/subscriptions/${subId}/entitlements`, {
      method: 'POST', headers: authz, body: JSON.stringify({ featureKey: 'api.requests', limitValue: 5 }),
    })).status, 201);
    assert.equal((await req(base, `/api/v1/billing/catalog/subscriptions/${subId}/entitlements`, {
      method: 'POST', headers: authz, body: JSON.stringify({ featureKey: 'api.requests', limitValue: 5 }),
    })).status, 409);

    const usageBody = { subscriptionId: subId, featureKey: 'api.requests', quantity: 3, periodStart, periodEnd, idempotencyKey: `usage-${suffix}-1` };
    const usage1 = await req(base, '/api/v1/billing/catalog/usage', { method: 'POST', headers: authz, body: JSON.stringify(usageBody) });
    assert.equal(usage1.status, 201);
    const usageReplay = await req(base, '/api/v1/billing/catalog/usage', { method: 'POST', headers: authz, body: JSON.stringify(usageBody) });
    assert.equal((usageReplay.body as { id: string }).id, (usage1.body as { id: string }).id);
    assert.equal((await req(base, '/api/v1/billing/catalog/usage', {
      method: 'POST', headers: authz, body: JSON.stringify({ ...usageBody, idempotencyKey: `usage-${suffix}-2`, quantity: 3 }),
    })).status, 400);
    const summary = (await req(base, '/api/v1/billing/catalog/usage/summary', { headers: authz })).body as Array<{ featureKey: string; totalQuantity: number }>;
    assert.equal(summary.find((s) => s.featureKey === 'api.requests')?.totalQuantity, 3);

    const invoice = await req(base, '/api/v1/tenant/billing/invoices', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ number: `BC-INV-${suffix}`, taxAmount: '0.000000', lines: [{ description: 'Growth', quantity: 1, unitAmount: '29.000000' }] }),
    });
    assert.equal(invoice.status, 201);
    const invoiceId = (invoice.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/billing/catalog/refunds', {
      method: 'POST', headers: authz, body: JSON.stringify({ billingInvoiceId: invoiceId, amount: '30.00', reason: 'overcharge' }),
    })).status, 400);
    const refund = await req(base, '/api/v1/billing/catalog/refunds', {
      method: 'POST', headers: authz, body: JSON.stringify({ billingInvoiceId: invoiceId, amount: '10.00', reason: 'credit' }),
    });
    assert.equal(refund.status, 201);
    assert.equal((await req(base, '/api/v1/billing/catalog/refunds', {
      method: 'POST', headers: authz, body: JSON.stringify({ billingInvoiceId: invoiceId, amount: '25.00', reason: 'excess' }),
    })).status, 400);
    assert.equal(((await req(base, '/api/v1/billing/catalog/refunds', { headers: authzB })).body as unknown[]).length, 0);

    assert.equal((await req(base, '/api/v1/billing/catalog/marketplace-flows', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: `partner-${suffix}`, licenseRef: 'LIC-1', custody: true }),
    })).status, 400);
    assert.equal((await req(base, '/api/v1/billing/catalog/marketplace-flows', {
      method: 'POST', headers: analystAuthz, body: JSON.stringify({ providerKey: `partner-${suffix}`, licenseRef: 'LIC-1' }),
    })).status, 403);
    const flow = await req(base, '/api/v1/billing/catalog/marketplace-flows', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: `partner-${suffix}`, licenseRef: `LIC-${suffix}` }),
    });
    assert.equal(flow.status, 201, JSON.stringify(flow.body));
    assert.equal((flow.body as { custodyProhibited: boolean; flowType: string }).custodyProhibited, true);
    assert.equal((flow.body as { custodyProhibited: boolean; flowType: string }).flowType, 'licensed_provider');
    assert.equal(((await req(base, '/api/v1/billing/catalog/marketplace-flows', { headers: authzB })).body as unknown[]).length, 0);

    assert.equal((await req(base, `/api/v1/billing/catalog/catalogs/${propId}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);
    const propPlan = await req(base, '/api/v1/billing/catalog/plans', {
      method: 'POST', headers: authz, body: JSON.stringify({ catalogId: propId, key: `property-${suffix}`, name: 'Property' }),
    });
    assert.equal(propPlan.status, 201);
    assert.equal((await req(base, `/api/v1/billing/catalog/plans/${(propPlan.body as { id: string }).id}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active' }),
    })).status, 201);
    const propPrice = await req(base, '/api/v1/billing/catalog/prices', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId: (propPlan.body as { id: string }).id, key: 'flat', amount: '99.00', billingInterval: 'one_time' }),
    });
    assert.equal((await req(base, '/api/v1/billing/catalog/subscriptions', {
      method: 'POST', headers: authz, body: JSON.stringify({ planId: (propPlan.body as { id: string }).id, priceId: (propPrice.body as { id: string }).id, billingAccountId: accountId }),
    })).status, 400);
    const events = (await req(base, '/api/v1/billing/catalog/events', { headers: authz })).body as Array<{ eventType: string }>;
    assert.ok(events.some((e) => e.eventType === 'billing.refund_issued'));
    assert.ok(events.some((e) => e.eventType === 'billing.marketplace_flow_created'));

    console.log('billing catalog and subscriptions integration suite: OK');
  } finally {
    await close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
