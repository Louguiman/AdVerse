import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { recordOutboxFailure, replayDeadLetters } from './outbox-failures';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = randomUUID();
  const eventId = randomUUID();
  const eventType = `test.replay.${eventId}`;
  try {
    await AppDataSource.query(
      `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,'Replay Test',$2,'internal','active','{}'::jsonb)`,
      [workspaceId, `replay-test-${eventId.slice(0, 8)}`],
    );
    await AppDataSource.query(
      `INSERT INTO outbox_events (id,workspace_id,event_type,aggregate_type,aggregate_id,payload,published_at,attempts,dead_lettered_at,dead_letter_reason)
       VALUES ($1,$2,$3,'test',$1,'{}'::jsonb,now(),3,now(),'boom')`,
      [eventId, workspaceId, eventType],
    );

    const replayed = await replayDeadLetters({ workspaceId, eventType });
    assert.equal(replayed, 1);
    const replayedRow = (await AppDataSource.query('SELECT published_at,attempts,dead_lettered_at FROM outbox_events WHERE id=$1', [eventId]))[0];
    assert.equal(replayedRow.published_at, null);
    assert.equal(replayedRow.attempts, 0);
    assert.equal(replayedRow.dead_lettered_at, null);

    await recordOutboxFailure(workspaceId, eventId, 'final failure', true);
    const deadRow = (await AppDataSource.query('SELECT dead_lettered_at,dead_letter_reason,last_error FROM outbox_events WHERE id=$1', [eventId]))[0];
    assert.ok(deadRow.dead_lettered_at);
    assert.equal(deadRow.dead_letter_reason, 'final failure');
    assert.equal(deadRow.last_error, 'final failure');
    console.log('outbox failure spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM outbox_events WHERE id=$1', [eventId]);
    await AppDataSource.query('DELETE FROM workspaces WHERE id=$1', [workspaceId]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => { console.error(err); process.exit(1); });
