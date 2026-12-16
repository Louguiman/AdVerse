import { AppDataSource, withWorkspaceContext } from '@adverse/database';

export interface CleanupDuplicateUsageOptions {
  workspaceId?: string;
  since?: Date;
  limit?: number;
  dryRun?: boolean;
}

export interface CleanupDuplicateUsageResult {
  groups: number;
  deleted: number;
  skipped: number;
}

interface DuplicateGroupRow {
  workspace_id: string;
  ids: string[];
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as T[];
  if (Array.isArray(result)) return result as T[];
  return [];
}

export async function cleanupDuplicateUsage(options: CleanupDuplicateUsageOptions = {}): Promise<CleanupDuplicateUsageResult> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const dryRun = options.dryRun !== false;
  const groups = extractRows<DuplicateGroupRow>(await AppDataSource.query(
    `SELECT workspace_id, ARRAY_AGG(id ORDER BY created_at ASC, id ASC) AS ids
     FROM agent_run_usage
     WHERE deleted_at IS NULL
       AND ($1::uuid IS NULL OR workspace_id = $1::uuid)
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
     GROUP BY workspace_id, run_id, step_id, provider, model, input_tokens, output_tokens, cost_micros_usd
     HAVING COUNT(*) > 1
     ORDER BY workspace_id ASC, run_id ASC
     LIMIT $3`,
    [options.workspaceId ?? null, options.since ?? null, limit],
  ));

  let deleted = 0;
  for (const group of groups) {
    const ids = Array.isArray(group.ids) ? group.ids : [];
    const duplicateIds = ids.slice(1);
    if (dryRun || duplicateIds.length === 0) continue;
    const result = await withWorkspaceContext(AppDataSource, { workspaceId: group.workspace_id }, async (manager) => {
      return extractRows<{ id: string }>(await manager.query(
        `UPDATE agent_run_usage
         SET deleted_at = now(), updated_at = now()
         WHERE workspace_id = $1::uuid
           AND id = ANY($2::uuid[])
           AND deleted_at IS NULL
         RETURNING id`,
        [group.workspace_id, duplicateIds],
      ));
    });
    deleted += result.length;
  }

  return { groups: groups.length, deleted, skipped: groups.length - deleted };
}
