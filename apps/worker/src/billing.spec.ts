import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleBillingOutboxEvent } from './billing';

async function main() {
  for (const eventType of [
    'billing.invoice.finalized',
    'billing.invoice.paid',
    'billing.invoice.voided',
    'billing.payment.failed',
    'billing.dunning.retry_scheduled',
    'billing.dunning.exhausted',
  ]) {
    const result = await handleBillingOutboxEvent({ eventType, workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} });
    assert.equal(result.outcome, 'acknowledged');
  }
  await assert.rejects(
    handleBillingOutboxEvent({ eventType: 'billing.unknown', workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} }),
    /Unsupported billing outbox event/,
  );
  console.log('billing worker spec: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
