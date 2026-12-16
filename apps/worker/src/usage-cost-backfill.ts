import { DEFAULT_REGISTRY, computeCostMicros } from '@adverse/ai-gateway';
import { AppDataSource, withWorkspaceContext } from '@adverse/database';

export interface BackfillUsageCostsOptions {
  workspaceId?: string;
  since?: Date;
  limit?: number;
  dryRun?: boolean;
}

export interface BackfillUsageCostsResult {
  scanned: number;
  updated: number;
  skipped: number;
}

interface UsageRow {
  id: string;
  workspace_id: string;
  provider: string;
  model: string | null;
  input_tokens: number;
  output_tokens: number;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as T[];
  if (Array.isArray(result)) return result as T[];
  return [];
}

export async function backfillUsageCosts(options: BackfillUsageCostsOptions = {}): Promise<BackfillUsageCostsResult> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const rows = extractRows<UsageRow>(await AppDataSource.query(
    `SELECT id, workspace_id, provider, model, input_tokens, output_tokens
     FROM agent_run_usage
     WHERE deleted_at IS NULL
       AND cost_micros_usd = 0
       AND (input_tokens > 0 OR output_tokens > 0)
       AND ($1::uuid IS NULL OR workspace_id = $1::uuid)
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
     ORDER BY created_at ASC
     LIMIT $3`,
    [options.workspaceId ?? null, options.since ?? null, limit],
  ));

  let updated = 0;
  for (const row of rows) {
    if (options.dryRun || !row.model) continue;
    const capabilities = DEFAULT_REGISTRY.get(row.provider, row.model);
    if (!capabilities) continue;
    const cost = computeCostMicros(
      { inputTokens: row.input_tokens, outputTokens: row.output_tokens },
      capabilities,
    );
    if (cost.totalMicros === '0') continue;
    const result = await withWorkspaceContext(AppDataSource, { workspaceId: row.workspace_id }, async (manager) => {
      return extractRows<{ id: string }>(await manager.query(
        `UPDATE agent_run_usage
         SET cost_micros_usd = $2::bigint, updated_at = now()
         WHERE id = $1
           AND workspace_id = $3::uuid
           AND cost_micros_usd = 0
           AND deleted_at IS NULL
         RETURNING id`,
        [row.id, cost.totalMicros, row.workspace_id],
      ));
    });
    updated += result.length;
  }

  return { scanned: rows.length, updated, skipped: rows.length - updated };
}
