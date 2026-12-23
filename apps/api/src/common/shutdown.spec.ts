import assert from 'node:assert/strict';
import { createApiShutdown } from './shutdown';

async function main() {
  const events: string[] = [];
  const shutdown = createApiShutdown(
    { close: async () => { events.push('app'); } },
    { take: async () => ({ count: 1, resetAt: 0 }), close: async () => { events.push('rate-limit-store'); } },
  );
  await Promise.all([shutdown(), shutdown()]);
  assert.deepEqual(events, ['app', 'rate-limit-store']);

  const withoutStore: string[] = [];
  await createApiShutdown({ close: async () => { withoutStore.push('app'); } }, { take: async () => ({ count: 1, resetAt: 0 }) })();
  assert.deepEqual(withoutStore, ['app']);
  console.log('api shutdown spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
