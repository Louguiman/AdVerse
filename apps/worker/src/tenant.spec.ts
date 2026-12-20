import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleTenantOutboxEvent } from './tenant';

async function main() {
  for (const eventType of [
    'tenant.workspace.created',
    'tenant.invitation.accepted',
    'tenant.subscription.changed',
    'tenant.support_ticket.created',
    'tenant.support_ticket.message_added',
    'tenant.support_ticket.status_changed',
  ]) {
    const result = await handleTenantOutboxEvent({ eventType, workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} });
    assert.equal(result.outcome, 'acknowledged');
  }
  await assert.rejects(
    handleTenantOutboxEvent({ eventType: 'tenant.unknown', workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} }),
    /Unsupported tenant outbox event/,
  );
  console.log('tenant worker spec: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
