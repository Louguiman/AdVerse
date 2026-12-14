import { AppDataSource, withWorkspaceContext } from '@adverse/database';

export async function recordOutboxFailure(workspaceId: string | null, eventId: string, error: string, deadLetter: boolean): Promise<void> {
  const sql = `UPDATE outbox_events
       SET last_error = $2,
           dead_lettered_at = CASE WHEN $3 THEN now() ELSE dead_lettered_at END,
           dead_letter_reason = CASE WHEN $3 THEN $2 ELSE dead_letter_reason END
     WHERE id = $1`;
  const params = [eventId, error.slice(0, 2000), deadLetter];
  if (workspaceId) {
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => m.query(sql, params));
    return;
  }
  await AppDataSource.query(sql, params);
}

export async function clearOutboxError(workspaceId: string | null, eventId: string): Promise<void> {
  const sql = `UPDATE outbox_events SET last_error = NULL, processed_at = now() WHERE id = $1`;
  if (workspaceId) {
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => m.query(sql, [eventId]));
    return;
  }
  await AppDataSource.query(sql, [eventId]);
}

export async function replayDeadLetters(options: { workspaceId: string; eventType?: string; limit?: number }): Promise<number> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 1000);
  return withWorkspaceContext(AppDataSource, { workspaceId: options.workspaceId }, async (m) => {
    const result = await m.query(
      `WITH candidates AS (
         SELECT id FROM outbox_events
         WHERE dead_lettered_at IS NOT NULL
           AND workspace_id = $1
           AND ($2::text IS NULL OR event_type = $2::text)
         ORDER BY dead_lettered_at ASC
         LIMIT $3
         FOR UPDATE SKIP LOCKED
       )
       UPDATE outbox_events o
          SET published_at = NULL,
              processed_at = NULL,
              attempts = 0,
              last_error = NULL,
              dead_lettered_at = NULL,
             dead_letter_reason = NULL
       FROM candidates c
       WHERE o.id = c.id
       RETURNING o.id`,
      [options.workspaceId, options.eventType ?? null, limit],
    );
    // TypeORM Postgres returns [rows, affected] for UPDATE ... RETURNING.
    const rows: Array<{ id: string }> = Array.isArray(result?.[0]) ? result[0] : result;
    return rows.length;
  });
}
