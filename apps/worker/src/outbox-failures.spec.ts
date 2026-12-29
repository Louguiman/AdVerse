import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Queue } from 'bullmq';
import { AppDataSource } from '@adverse/database';
import { recordOutboxFailure, replayDeadLetters } from './outbox-failures';
import { reconcileStuckEvents } from './outbox-reconciler';
import { QUEUES } from './queues/routes';

async function insertWorkspace(workspaceId: string, slug: string) {
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Replay ${slug}`, slug],
  );
}

async function insertEvent(id: string, workspaceId: string, eventType: string, deadLetter: boolean) {
  await AppDataSource.query(
    `INSERT INTO outbox_events (id,workspace_id,event_type,aggregate_type,aggregate_id,payload,published_at,attempts,dead_lettered_at,dead_letter_reason)
     VALUES ($1,$2,$3,'test',$1,'{}'::jsonb,$4,$5,$6,$7)`,
    [id, workspaceId, eventType, deadLetter ? null : new Date(), deadLetter ? 3 : 0, deadLetter ? new Date() : null, deadLetter ? 'boom' : null],
  );
}

async function readEvent(id: string) {
  return (await AppDataSource.query(
    'SELECT published_at,processed_at,attempts,dead_lettered_at,dead_letter_reason,last_error FROM outbox_events WHERE id=$1',
    [id],
  ))[0];
}

async function insertStaleQueuedEvent(id: string, workspaceId: string, eventType: string) {
  await AppDataSource.query(
    `INSERT INTO outbox_events (id,workspace_id,event_type,aggregate_type,aggregate_id,payload,published_at,attempts,created_at)
     VALUES ($1,$2,$3,'test',$1,'{}'::jsonb,NULL,1, now() - interval '2 minutes')`,
    [id, workspaceId, eventType],
  );
}

async function insertStuckEvent(id: string, workspaceId: string, eventType: string) {
  await AppDataSource.query(
    `INSERT INTO outbox_events (id,workspace_id,event_type,aggregate_type,aggregate_id,payload,published_at,attempts)
     VALUES ($1,$2,$3,'test',$1,'{}'::jsonb,$4,1)`,
    [id, workspaceId, eventType, new Date(Date.now() - 120_000)],
  );
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const wsA = randomUUID();
  const wsB = randomUUID();
  const e1 = randomUUID();
  const e2 = randomUUID();
  const e3 = randomUUID();
  const eB = randomUUID();
  const typeA1 = `test.replay.a1.${e1.slice(0, 8)}`;
  const typeA2 = `test.replay.a2.${e2.slice(0, 8)}`;
  const typeActive = `test.replay.active.${e3.slice(0, 8)}`;
  try {
    await AppDataSource.query('DELETE FROM outbox_events');
    await insertWorkspace(wsA, `replay-a-${e1.slice(0, 8)}`);
    await insertWorkspace(wsB, `replay-b-${eB.slice(0, 8)}`);
    await insertEvent(e1, wsA, typeA1, true);
    await insertEvent(e2, wsA, typeA2, true);
    await insertEvent(e3, wsA, typeActive, false);
    // same event type as e1 but a different workspace: must never be replayed cross-tenant
    await insertEvent(eB, wsB, typeA1, true);

    // event-type scoped replay only touches the matching event in the workspace
    assert.equal(await replayDeadLetters({ workspaceId: wsA, eventType: typeA1 }), 1);
    const replayedE1 = await readEvent(e1);
    assert.equal(replayedE1.published_at, null);
    assert.equal(replayedE1.attempts, 0);
    assert.equal(replayedE1.dead_lettered_at, null);
    assert.ok((await readEvent(e2)).dead_lettered_at, 'unrelated event must stay dead-lettered');
    assert.ok((await readEvent(eB)).dead_lettered_at, 'other workspace event must stay dead-lettered');

    // replay is idempotent once events are live again
    assert.equal(await replayDeadLetters({ workspaceId: wsA, eventType: typeA1 }), 0);

    // limit is applied per call and workspace
    assert.equal(await replayDeadLetters({ workspaceId: wsA, limit: 1 }), 1);
    assert.equal(await replayDeadLetters({ workspaceId: wsA }), 0);

    // cross-workspace replay only affects the requested workspace
    assert.equal(await replayDeadLetters({ workspaceId: wsB }), 1);
    assert.equal((await readEvent(eB)).dead_lettered_at, null);
    assert.ok((await readEvent(e1)).published_at === null);

    // transient failure records error without dead-lettering; final attempt dead-letters
    await recordOutboxFailure(wsA, e3, 'transient error', false);
    const transient = await readEvent(e3);
    assert.equal(transient.last_error, 'transient error');
    assert.equal(transient.dead_lettered_at, null);

    await recordOutboxFailure(wsA, e3, 'final failure', true);
    const dead = await readEvent(e3);
    assert.ok(dead.dead_lettered_at);
    assert.equal(dead.dead_letter_reason, 'final failure');
    assert.equal(dead.last_error, 'final failure');

    const eStuck = randomUUID();
    const typeStuck = `test.reconcile.${eStuck.slice(0, 8)}`;
    await insertStuckEvent(eStuck, wsA, typeStuck);
    const added: string[] = [];
    let jobState: string | null = null;
    const fakeQueue = {
      getJob: async () => (jobState === null ? null : {
        getState: async () => jobState,
        attemptsMade: 3,
        opts: { attempts: 3 },
        failedReason: 'boom',
      }),
      add: async (_name: string, _data: unknown, opts: { jobId: string }) => {
        added.push(opts.jobId);
        return {};
      },
    } as unknown as Queue;
    const queues = { [QUEUES.events]: fakeQueue } as Record<string, Queue>;
    const firstPass = await reconcileStuckEvents(queues, { staleAfterMs: 60_000, limit: 50 });
    assert.ok(firstPass.requeued >= 1);
    assert.ok(added.includes(eStuck));
    assert.equal((await readEvent(eStuck)).attempts, 2);

    await AppDataSource.query(
      `UPDATE outbox_events SET published_at = $2, processed_at = NULL WHERE id = $1`,
      [eStuck, new Date(Date.now() - 120_000)],
    );
    jobState = 'completed';
    const secondPass = await reconcileStuckEvents(queues, { staleAfterMs: 60_000, limit: 50 });
    assert.ok(secondPass.completed >= 1);
    assert.ok((await readEvent(eStuck)).processed_at);

    // stale queued (unpublished) events are also recovered by the reconciler
    const eQueued = randomUUID();
    const typeQueued = `test.reconcile.queued.${eQueued.slice(0, 8)}`;
    await insertStaleQueuedEvent(eQueued, wsA, typeQueued);
    const queuedAdded: string[] = [];
    const queuedQueue = {
      getJob: async () => null,
      add: async (_name: string, _data: unknown, opts: { jobId: string }) => {
        queuedAdded.push(opts.jobId);
        return {};
      },
    } as unknown as Queue;
    const queuedQueues: Record<string, Queue> = {};
    for (const queueName of Object.values(QUEUES)) {
      queuedQueues[queueName] = queuedQueue;
    }
    const queuedPass = await reconcileStuckEvents(queuedQueues, { staleAfterMs: 60_000, limit: 50 });
    assert.ok(queuedPass.requeued >= 1);
    assert.ok(queuedAdded.includes(eQueued));
    const queuedRow = (await AppDataSource.query('SELECT published_at FROM outbox_events WHERE id=$1', [eQueued]))[0];
    assert.ok(queuedRow.published_at, 'stale queued event must be published by the reconciler');

    console.log('outbox failure spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM outbox_events WHERE workspace_id = ANY($1::uuid[])', [[wsA, wsB]]);
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[wsA, wsB]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
