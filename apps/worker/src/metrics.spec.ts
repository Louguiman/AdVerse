import type { AddressInfo } from 'node:net';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { collectWorkerMetrics, createWorkerMetricsServer, renderWorkerMetrics, type QueueMetricsSource } from './metrics';

async function insertFixture(workspaceId: string, id: string, eventType: string, secondOld: boolean): Promise<void> {
  await AppDataSource.query(
    `INSERT INTO outbox_events (id,workspace_id,event_type,aggregate_type,aggregate_id,payload,published_at,attempts,dead_lettered_at,dead_letter_reason)
     VALUES ($1,$2,$3,'test',$1,'{}'::jsonb,$4,$5,$6,$7)`,
    [
      id,
      workspaceId,
      eventType,
      secondOld ? new Date(Date.now() - 120_000) : new Date(),
      secondOld ? 1 : 3,
      secondOld ? null : new Date(),
      secondOld ? null : 'metrics fixture',
    ],
  );
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = randomUUID();
  const pendingId = randomUUID();
  const deadLetterId = randomUUID();
  const pendingType = `test.metrics.pending.${pendingId.slice(0, 8)}`;
  const deadLetterType = `test.metrics.dead.${deadLetterId.slice(0, 8)}`;
  const fakeQueues: Record<string, QueueMetricsSource> = {
    'adverse-events': {
      getJobCounts: async () => ({ waiting: 3, delayed: 1 }),
      getJobs: async () => [{ timestamp: Date.now() - 180_000 }],
    } as unknown as QueueMetricsSource,
    'broken-queue': {
      getJobCounts: async () => { throw new Error('metrics fixture queue error'); },
      getJobs: async () => [],
    } as unknown as QueueMetricsSource,
  };
  const server = createWorkerMetricsServer(fakeQueues);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    await AppDataSource.query(
      `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
      [workspaceId, `Metrics ${workspaceId.slice(0, 8)}`, `metrics-${workspaceId.slice(0, 8)}`],
    );
    await insertFixture(workspaceId, pendingId, pendingType, true);
    await insertFixture(workspaceId, deadLetterId, deadLetterType, false);

    const metrics = await collectWorkerMetrics(fakeQueues);
    assert.equal(metrics.dbUp, 1);
    assert.ok(metrics.dbProbeDurationSeconds >= 0);
    assert.ok(metrics.oldestPendingOutboxAgeSeconds >= 90);
    assert.ok(metrics.deadLetterTotal >= 1);
    assert.equal(metrics.queueUp['adverse-events'], 1);
    assert.equal(metrics.queueWaitingJobs['adverse-events'], 4);
    assert.ok(metrics.queueOldestWaitingAgeSeconds['adverse-events'] >= 150);
    assert.equal(metrics.queueUp['broken-queue'], 0);

    const text = renderWorkerMetrics(metrics);
    assert.match(text, /adverse_db_up 1/);
    assert.match(text, /adverse_db_query_duration_seconds \d+(\.\d+)?/);
    assert.match(text, /adverse_outbox_oldest_pending_age_seconds \d+(\.\d+)?/);
    assert.match(text, /adverse_dead_letter_total \d+/);
    assert.match(text, /adverse_queue_up\{queue="adverse-events"\} 1/);
    assert.match(text, /adverse_queue_waiting_jobs\{queue="adverse-events"\} 4/);
    assert.match(text, /adverse_queue_oldest_waiting_age_seconds\{queue="adverse-events"\} \d+(\.\d+)?/);
    assert.match(text, /adverse_queue_up\{queue="broken-queue"\} 0/);

    const address = server.address() as AddressInfo;
    const live = await fetch(`http://127.0.0.1:${address.port}/health/live`);
    assert.equal(live.status, 200);
    assert.equal(await live.text(), 'ok');
    const ready = await fetch(`http://127.0.0.1:${address.port}/health/ready`);
    assert.equal(ready.status, 200);
    assert.equal(await ready.text(), 'ready');
    const notFound = await fetch(`http://127.0.0.1:${address.port}/unknown`);
    assert.equal(notFound.status, 404);
    const response = await fetch(`http://127.0.0.1:${address.port}/metrics`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /adverse_queue_up\{queue="adverse-events"\} 1/);

    console.log('worker metrics spec: OK');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await AppDataSource.query('DELETE FROM outbox_events WHERE workspace_id = $1', [workspaceId]);
    await AppDataSource.query('DELETE FROM workspaces WHERE id = $1', [workspaceId]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
