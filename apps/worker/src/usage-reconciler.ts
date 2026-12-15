import { AppDataSource } from '@adverse/database';

export interface UsageReconciliationOptions {
  workspaceId?: string;
  since?: Date;
  limit?: number;
}

export interface UsageRunIssue {
  workspaceId: string;
  runId: string;
  status: string;
  createdAt: Date;
  usageRows: number;
  inputTokens: number;
  outputTokens: number;
  costMicrosUsd: string;
}

export interface DuplicateUsageIssue {
  workspaceId: string;
  runId: string;
  stepId: string | null;
  provider: string;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  costMicrosUsd: string;
  occurrences: number;
}

export interface UsageReconciliationReport {
  scannedRuns: number;
  missingUsage: UsageRunIssue[];
  zeroUsage: UsageRunIssue[];
  duplicateUsage: DuplicateUsageIssue[];
}

interface RunUsageRow {
  id: string;
  workspace_id: string;
  status: string;
  created_at: Date;
  usage_rows: string;
  input_tokens: string | null;
  output_tokens: string | null;
  cost_micros_usd: string | null;
}

interface DuplicateUsageRow {
  workspace_id: string;
  run_id: string;
  step_id: string | null;
  provider: string;
  model: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_micros_usd: string;
  occurrences: string;
}

function numeric(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toRunIssue(row: RunUsageRow): UsageRunIssue {
  return {
    workspaceId: row.workspace_id,
    runId: row.id,
    status: row.status,
    createdAt: row.created_at,
    usageRows: numeric(row.usage_rows),
    inputTokens: numeric(row.input_tokens),
    outputTokens: numeric(row.output_tokens),
    costMicrosUsd: row.cost_micros_usd ?? '0',
  };
}

export async function reconcileUsage(options: UsageReconciliationOptions = {}): Promise<UsageReconciliationReport> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const params = [options.workspaceId ?? null, options.since ?? null, limit];
  const runs = await AppDataSource.query(
    `WITH terminal_runs AS (
       SELECT r.id, r.workspace_id, r.status, r.created_at,
              COUNT(u.id)::int AS usage_rows,
              SUM(u.input_tokens)::bigint AS input_tokens,
              SUM(u.output_tokens)::bigint AS output_tokens,
              SUM(u.cost_micros_usd)::bigint AS cost_micros_usd
       FROM agent_runs r
       LEFT JOIN agent_run_usage u
         ON u.workspace_id = r.workspace_id
        AND u.run_id = r.id
        AND u.deleted_at IS NULL
       WHERE r.deleted_at IS NULL
         AND r.status IN ('succeeded','failed','cancelled','awaiting_approval')
         AND ($1::uuid IS NULL OR r.workspace_id = $1::uuid)
         AND ($2::timestamptz IS NULL OR r.created_at >= $2::timestamptz)
       GROUP BY r.id, r.workspace_id, r.status, r.created_at
       ORDER BY r.created_at DESC
       LIMIT $3
     )
     SELECT * FROM terminal_runs`,
    params,
  ) as RunUsageRow[];

  const duplicates = await AppDataSource.query(
    `SELECT workspace_id, run_id, step_id, provider, model,
            input_tokens, output_tokens, cost_micros_usd::text AS cost_micros_usd,
            COUNT(*)::int AS occurrences
     FROM agent_run_usage
     WHERE deleted_at IS NULL
       AND ($1::uuid IS NULL OR workspace_id = $1::uuid)
       AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
     GROUP BY workspace_id, run_id, step_id, provider, model, input_tokens, output_tokens, cost_micros_usd
     HAVING COUNT(*) > 1
     ORDER BY occurrences DESC, run_id ASC
     LIMIT $3`,
    params,
  ) as DuplicateUsageRow[];

  return {
    scannedRuns: runs.length,
    missingUsage: runs.filter((row) => numeric(row.usage_rows) === 0).map(toRunIssue),
    zeroUsage: runs
      .filter((row) => numeric(row.usage_rows) > 0)
      .filter((row) => numeric(row.input_tokens) === 0 && numeric(row.output_tokens) === 0 && numeric(row.cost_micros_usd) === 0)
      .map(toRunIssue),
    duplicateUsage: duplicates.map((row) => ({
      workspaceId: row.workspace_id,
      runId: row.run_id,
      stepId: row.step_id,
      provider: row.provider,
      model: row.model,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      costMicrosUsd: row.cost_micros_usd,
      occurrences: numeric(row.occurrences),
    })),
  };
}
