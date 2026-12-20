import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleDeveloperOutboxEvent } from './developer';

async function main() {
  for (const eventType of ['developer.api_key.created', 'developer.api_key.revoked']) {
    const result = await handleDeveloperOutboxEvent({ eventType, workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} });
    assert.equal(result.outcome, 'acknowledged');
  }
  await assert.rejects(
    handleDeveloperOutboxEvent({ eventType: 'developer.unknown', workspaceId: randomUUID(), aggregateId: randomUUID(), payload: {} }),
    /Unsupported developer outbox event/,
  );
  console.log('developer worker spec: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
