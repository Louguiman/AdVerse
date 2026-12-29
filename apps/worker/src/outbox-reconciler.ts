import { Queue } from 'bullmq';
import { AppDataSource } from '@adverse/database';
import { queueForEvent } from './queues/routes';

interface StuckEventRow {
  id: string;
  workspace_id: string | null;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: unknown;
  attempts: number;
}

export async function reconcileStuckEvents(
  queues: Record<string, Queue>,
  options: { staleAfterMs?: number; limit?: number } = {},
): Promise<{ scanned: number; requeued: number; completed: number; deadLettered: number }> {
  const staleAfterMs = Math.max(options.staleAfterMs ?? 60_000, 1_000);
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 500);
  const cutoff = new Date(Date.now() - staleAfterMs);
  const rows = await AppDataSource.query(
    `SELECT id, workspace_id, event_type, aggregate_type, aggregate_id, payload, attempts
     FROM outbox_events
     WHERE (
       (published_at IS NOT NULL AND published_at < $1 AND processed_at IS NULL AND dead_lettered_at IS NULL)
       OR
       (published_at IS NULL AND processed_at IS NULL AND dead_lettered_at IS NULL AND created_at < $1)
     )
     ORDER BY COALESCE(published_at, created_at) ASC
     LIMIT $2
     FOR UPDATE SKIP LOCKED`,
    [cutoff, limit],
  ) as StuckEventRow[];

  let requeued = 0;
  let completed = 0;
  let deadLettered = 0;
  for (const row of rows) {
    const queue = queues[queueForEvent(row.event_type)];
    const job = await queue.getJob(row.id);
    if (!job) {
      await queue.add(
        row.event_type,
        {
          eventId: row.id,
          workspaceId: row.workspace_id,
          eventType: row.event_type,
          aggregateType: row.aggregate_type,
          aggregateId: row.aggregate_id,
          payload: row.payload,
        },
        { jobId: row.id, removeOnComplete: 1000, removeOnFail: 5000, attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
      await AppDataSource.query(
        `UPDATE outbox_events SET published_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1`,
        [row.id],
      );
      requeued += 1;
      continue;
    }
    const state = await job.getState();
    if (state === 'completed') {
      await AppDataSource.query(
        `UPDATE outbox_events SET processed_at = now(), last_error = NULL WHERE id = $1`,
        [row.id],
      );
      completed += 1;
      continue;
    }
    if (state === 'failed' && job.attemptsMade >= (job.opts?.attempts ?? 3)) {
      await AppDataSource.query(
        `UPDATE outbox_events SET dead_lettered_at = now(), dead_letter_reason = $2, last_error = $2 WHERE id = $1`,
        [row.id, (job.failedReason ?? 'reconciler: retries exhausted').slice(0, 2000)],
      );
      deadLettered += 1;
    }
  }
  return { scanned: rows.length, requeued, completed, deadLettered };
}
