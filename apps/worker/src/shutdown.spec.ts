import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createWorkerShutdown } from './shutdown';

async function main() {
  const events: string[] = [];
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let dataSourceInitialized = true;

  const shutdown = createWorkerShutdown({
    metricsServer: server,
    workers: [
      { close: async () => { events.push('worker:1'); } },
      { close: async () => { events.push('worker:2'); } },
    ],
    queues: [
      { close: async () => { events.push('queue:1'); } },
    ],
    connection: { quit: async () => { events.push('redis'); return 'OK'; } },
    dataSource: {
      get isInitialized() { return dataSourceInitialized; },
      destroy: async () => { events.push('db'); },
    },
  });

  await Promise.all([shutdown(), shutdown()]);
  assert.deepEqual(events.slice(0, 4), ['worker:1', 'worker:2', 'queue:1', 'redis']);
  assert.equal(events.filter((event) => event === 'db').length, 1);
  assert.equal(server.listening, false);

  const secondEvents: string[] = [];
  const shutdownWithoutDb = createWorkerShutdown({
    metricsServer: { close: (cb) => cb(), closeAllConnections: () => undefined },
    workers: [],
    queues: [],
    connection: { quit: async () => { secondEvents.push('redis'); return 'OK'; } },
    dataSource: { isInitialized: false, destroy: async () => { secondEvents.push('db'); } },
  });
  await shutdownWithoutDb();
  assert.deepEqual(secondEvents, ['redis']);

  console.log('worker shutdown spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
