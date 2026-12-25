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
    const ownerA = await bootstrapOwner(base);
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
