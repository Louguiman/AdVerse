import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { handleDeveloperOutboxEvent } from '../../../worker/src/developer';
import { bootstrapOwner, req, startIntegrationApp, switchWorkspace } from './harness';

async function main() {
  const { base, close } = await startIntegrationApp();
  try {
    if (!AppDataSource.isInitialized) await AppDataSource.initialize();
    await AppDataSource.query('DELETE FROM workspace_quota_counters');
    const ownerA = await bootstrapOwner(base);
    const ownerPlan = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal(ownerPlan.status, 201);
    const token = ownerA.authz.authorization.replace('Bearer ', '');
    const suffix = randomUUID().slice(0, 8);
    const created = await req(base, '/api/v1/tenant/workspaces', {
      method: 'POST',
      headers: ownerA.authz,
      body: JSON.stringify({ name: `Isolation ${suffix}`, slug: `isolation-${suffix}`, type: 'internal' }),
    });
    assert.equal(created.status, 201);
    const workspaceB = (created.body as { workspace: { id: string } }).workspace.id;
    assert.ok(workspaceB && workspaceB !== ownerA.workspaceId);
    const authzB = await switchWorkspace(base, token, workspaceB);
    const planSwitch = await req(base, '/api/v1/tenant/subscription', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ planKey: 'growth' }),
    });
    assert.equal(planSwitch.status, 201);

    const portfolio = await req(base, '/api/v1/portfolios', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ name: 'Isolated Portfolio', slug: `iso-portfolio-${suffix}` }),
    });
    assert.equal(portfolio.status, 201);
    const portfolioId = (portfolio.body as { id: string }).id;

    const listA = await req(base, '/api/v1/portfolios?limit=100', { headers: ownerA.authz });
    assert.equal(listA.status, 200);
    assert.equal((listA.body as Array<{ id: string }>).some((row) => row.id === portfolioId), false);

    const opportunity = await req(base, '/api/v1/opportunities', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ title: 'Isolated Opportunity', slug: `iso-opp-${suffix}` }),
    });
    assert.equal(opportunity.status, 201);
    const opportunityId = (opportunity.body as { id: string }).id;
    const scoreBody = JSON.stringify({
      demandScore: 80,
      monetizationScore: 70,
      competitionScore: 40,
      intentScore: 90,
      executionScore: 60,
      fitScore: 85,
    });
    assert.equal((await req(base, `/api/v1/opportunities/${opportunityId}`, { headers: authzB })).status, 200);
    assert.equal((await req(base, `/api/v1/opportunities/${opportunityId}`, { headers: ownerA.authz })).status, 404);
    assert.equal((await req(base, `/api/v1/opportunities/${opportunityId}/score`, {
      method: 'POST',
      headers: ownerA.authz,
      body: scoreBody,
    })).status, 404);
    assert.equal((await req(base, `/api/v1/opportunities/${opportunityId}/score`, {
      method: 'POST',
      headers: authzB,
      body: scoreBody,
    })).status, 201);

    const billingAccount = await req(base, '/api/v1/tenant/billing/account', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ providerKey: 'manual', billingEmail: `billing-${suffix}@adverse.local`, currency: 'USD' }),
    });
    assert.equal(billingAccount.status, 201);
    const invoice = await req(base, '/api/v1/tenant/billing/invoices', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({
        number: `ISO-INV-${suffix}`,
        taxAmount: '0.000000',
        planKey: 'growth',
        lines: [{ description: 'Seats', quantity: 1, unitAmount: '10.000000' }],
      }),
    });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.body));
    const invoiceId = (invoice.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/tenant/billing/invoices/${invoiceId}`, { headers: ownerA.authz })).status, 404);
    assert.equal((await req(base, `/api/v1/tenant/billing/invoices/${invoiceId}/finalize`, {
      method: 'POST',
      headers: ownerA.authz,
    })).status, 404);
    const invoicesA = await req(base, '/api/v1/tenant/billing/invoices', { headers: ownerA.authz });
    assert.equal(invoicesA.status, 200);
    assert.equal((invoicesA.body as Array<{ id: string }>).some((row) => row.id === invoiceId), false);

    const exportRequest = await req(base, '/api/v1/tenant/compliance/exports', {
      method: 'POST',
      headers: authzB,
      body: JSON.stringify({ format: 'json', metadata: { isolation: suffix } }),
    });
    assert.equal(exportRequest.status, 201);
    const exportId = (exportRequest.body as { id: string }).id;
    assert.equal((await req(base, `/api/v1/tenant/compliance/exports/${exportId}`, { headers: authzB })).status, 200);
    assert.equal((await req(base, `/api/v1/tenant/compliance/exports/${exportId}`, { headers: ownerA.authz })).status, 404);
    const exportsA = await req(base, '/api/v1/tenant/compliance/exports', { headers: ownerA.authz });
    assert.equal(exportsA.status, 200);
    assert.equal((exportsA.body as Array<{ id: string }>).some((row) => row.id === exportId), false);

    if (!AppDataSource.isInitialized) await AppDataSource.initialize();

    process.env.DEVELOPER_WEBHOOK_SECRET_TEST = 'test-webhook-secret';
    process.env.WEBHOOK_ALLOW_PRIVATE_URLS = 'true';
    const received: string[] = [];
    const webhookServer = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += chunk.toString(); });
      request.on('end', () => { received.push(body); response.statusCode = 204; response.end(); });
    });
    await new Promise<void>((resolve) => webhookServer.listen(0, '127.0.0.1', resolve));
    webhookServer.unref();
    const webhookPort = (webhookServer.address() as AddressInfo).port;
    try {
      const endpoint = await req(base, '/api/v1/developer/webhooks', {
        method: 'POST',
        headers: authzB,
        body: JSON.stringify({
          name: `iso-webhook-${suffix}`,
          url: `http://127.0.0.1:${webhookPort}/hook`,
          secretRef: 'env:DEVELOPER_WEBHOOK_SECRET_TEST',
          events: ['developer.webhook.test'],
        }),
      });
      assert.equal(endpoint.status, 201);
      const testDelivery = await req(base, `/api/v1/developer/webhooks/${(endpoint.body as { id: string }).id}/test`, {
        method: 'POST',
        headers: authzB,
      });
      assert.equal(testDelivery.status, 201);
      const deliveryId = (testDelivery.body as { id: string }).id;
      const event = {
        eventType: 'developer.webhook.delivery_requested',
        workspaceId: workspaceB,
        aggregateId: deliveryId,
        payload: { workspaceId: workspaceB, deliveryId },
      };
      const first = await handleDeveloperOutboxEvent(event);
      assert.equal(first.outcome, 'delivered');
      assert.equal(received.length, 1);
      const replay = await handleDeveloperOutboxEvent(event);
      assert.equal(replay.outcome, 'already_processed');
      assert.equal(received.length, 1);
      await assert.rejects(
        handleDeveloperOutboxEvent({ ...event, workspaceId: ownerA.workspaceId }),
        /Webhook delivery not found/,
      );
      const deliveriesA = await req(base, '/api/v1/developer/webhook-deliveries', { headers: ownerA.authz });
      assert.equal(deliveriesA.status, 200);
      assert.equal((deliveriesA.body as Array<{ id: string }>).some((row) => row.id === deliveryId), false);
    } finally {
      await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    }

    console.log('integration isolation suite: OK');
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
