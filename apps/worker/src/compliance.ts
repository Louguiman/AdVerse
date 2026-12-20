import { QueryFailedError, type EntityManager } from 'typeorm';
import {
  AppDataSource,
  AuditLog,
  DataDeletionRequest,
  DataDeletionStatus,
  DataExportRequest,
  DataExportStatus,
  withWorkspaceContext,
} from '@adverse/database';

export interface ComplianceOutboxEventInput {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
}

const SENSITIVE_COLUMNS = new Set([
  'password_hash',
  'token_hash',
  'key_hash',
  'secret_ref',
  'secret',
  'access_token',
  'refresh_token',
  'private_key',
]);

const EXCLUDED_EXPORT_TABLES = new Set(['data_export_requests', 'outbox_events']);

export async function handleComplianceOutboxEvent(input: ComplianceOutboxEventInput) {
  if (input.eventType === 'compliance.export_requested') return handleExportRequested(input);
  if (input.eventType === 'compliance.deletion_approved') return handleDeletionApproved(input);
  throw new Error(`Unsupported compliance outbox event: ${input.eventType}`);
}

async function handleExportRequested(input: ComplianceOutboxEventInput) {
  const exportId = typeof input.payload?.exportId === 'string' ? input.payload.exportId : input.aggregateId;
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (manager) => {
    const repository = manager.getRepository(DataExportRequest);
    const request = await repository.findOne({ where: { id: exportId, workspaceId: input.workspaceId } });
    if (!request) throw new Error('Data export request not found');
    if (request.status === DataExportStatus.COMPLETED) {
      return { ok: true, outcome: 'already_processed' as const, exportId: request.id };
    }
    request.status = DataExportStatus.PROCESSING;
    request.startedAt = new Date();
    request.completedAt = null;
    request.errorMessage = null;
    await repository.save(request);

    try {
      const result = await buildWorkspaceExport(manager, input.workspaceId);
      request.status = DataExportStatus.COMPLETED;
      request.result = result;
      request.completedAt = new Date();
      await repository.save(request);
      await manager.getRepository(AuditLog).insert({
        workspaceId: input.workspaceId,
        actorId: null,
        action: 'compliance.export_completed',
        resourceType: 'data_export_request',
        resourceId: request.id,
        metadata: { tableCount: Object.keys(result.tables).length } as any,
        ipAddress: null,
      });
      return { ok: true, outcome: 'completed' as const, exportId: request.id };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      request.status = DataExportStatus.FAILED;
      request.errorMessage = message.slice(0, 2000);
      request.completedAt = new Date();
      await repository.save(request);
      await manager.getRepository(AuditLog).insert({
        workspaceId: input.workspaceId,
        actorId: null,
        action: 'compliance.export_failed',
        resourceType: 'data_export_request',
        resourceId: request.id,
        metadata: { error: request.errorMessage } as any,
        ipAddress: null,
      });
      return { ok: true, outcome: 'failed' as const, exportId: request.id, error: request.errorMessage };
    }
  });
}

async function handleDeletionApproved(input: ComplianceOutboxEventInput) {
  const deletionId = typeof input.payload?.deletionId === 'string' ? input.payload.deletionId : input.aggregateId;
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (manager) => {
    const repository = manager.getRepository(DataDeletionRequest);
    const request = await repository.findOne({ where: { id: deletionId, workspaceId: input.workspaceId } });
    if (!request) throw new Error('Data deletion request not found');
    if (request.status === DataDeletionStatus.COMPLETED) {
      return { ok: true, outcome: 'already_processed' as const, deletionId: request.id };
    }
    if (request.status !== DataDeletionStatus.APPROVED) {
      return { ok: true, outcome: 'skipped' as const, deletionId: request.id, status: request.status };
    }
    request.status = DataDeletionStatus.PROCESSING;
    request.errorMessage = null;
    await repository.save(request);
    if (request.requestedBy) await manager.query(`SELECT set_config('app.user_id', $1, true)`, [request.requestedBy]);

    const purge = await purgeWorkspace(manager, input.workspaceId);
    request.status = DataDeletionStatus.COMPLETED;
    request.completedAt = new Date();
    request.result = { deletedAt: new Date().toISOString(), workspaceDeleted: true, ...purge };
    await repository.save(request);
    await manager.query(`DELETE FROM workspaces WHERE id = $1`, [input.workspaceId]);
    return { ok: true, outcome: 'completed' as const, deletionId: request.id, rowsDeleted: purge.rowsDeleted };
  });
}

async function purgeWorkspace(manager: EntityManager, workspaceId: string) {
  const tableRows = await manager.query(
    `SELECT c.relname AS table_name
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       AND c.relname <> 'data_deletion_requests'
       AND EXISTS (
         SELECT 1 FROM information_schema.columns col
         WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
       )
     ORDER BY c.relname`,
  ) as Array<{ table_name: string }>;
  const remaining = new Set(tableRows.map((row) => row.table_name));
  const counts: Record<string, number> = {};
  let rowsDeleted = 0;
  let passes = 0;
  while (remaining.size > 0) {
    let progress = false;
    for (const table of [...remaining]) {
      await manager.query('SAVEPOINT purge_workspace_table');
      try {
        const rows = await manager.query(
          `WITH deleted AS (
             DELETE FROM ${quoteIdent(table)} WHERE workspace_id = $1 RETURNING 1
           ) SELECT count(*)::int AS affected FROM deleted`,
          [workspaceId],
        ) as Array<{ affected: number }>;
        await manager.query('RELEASE SAVEPOINT purge_workspace_table');
        const affected = rows[0]?.affected ?? 0;
        if (affected > 0) counts[table] = affected;
        rowsDeleted += affected;
        remaining.delete(table);
        progress = true;
      } catch (error) {
        await manager.query('ROLLBACK TO SAVEPOINT purge_workspace_table');
        if (!isForeignKeyViolation(error)) throw error;
      }
    }
    passes += 1;
    if (!progress) throw new Error(`Unable to purge workspace tables: ${[...remaining].join(', ')}`);
    if (passes > 20) throw new Error('Workspace purge did not converge');
  }
  return { tablesPurged: Object.keys(counts).length, rowsDeleted, counts };
}

async function buildWorkspaceExport(manager: { query: (sql: string, params?: unknown[]) => Promise<unknown> }, workspaceId: string) {
  const limit = Math.min(Math.max(Number(process.env.DATA_EXPORT_ROW_LIMIT ?? 10_000), 1), 100_000);
  const workspaceRows = await manager.query(`SELECT * FROM workspaces WHERE id = $1`, [workspaceId]) as Array<Record<string, unknown>>;
  const tableRows = await manager.query(
    `SELECT c.relname AS table_name
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       AND EXISTS (
         SELECT 1 FROM information_schema.columns col
         WHERE col.table_schema = 'public' AND col.table_name = c.relname AND col.column_name = 'workspace_id'
       )
     ORDER BY c.relname`,
  ) as Array<{ table_name: string }>;
  const tables: Record<string, { count: number; truncated: boolean; rows: Array<Record<string, unknown>> }> = {};
  for (const { table_name: table } of tableRows) {
    if (EXCLUDED_EXPORT_TABLES.has(table)) continue;
    const rows = await manager.query(
      `SELECT * FROM ${quoteIdent(table)} WHERE workspace_id = $1 LIMIT $2`,
      [workspaceId, limit],
    ) as Array<Record<string, unknown>>;
    tables[table] = {
      count: rows.length,
      truncated: rows.length === limit,
      rows: rows.map(redactRow),
    };
  }
  return {
    exportedAt: new Date().toISOString(),
    workspaceId,
    workspace: workspaceRows[0] ? redactRow(workspaceRows[0]) : null,
    tables,
  };
}

function redactRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([column, value]) => [column, isSensitiveColumn(column) ? '[redacted]' : value]),
  );
}

function isSensitiveColumn(column: string): boolean {
  return SENSITIVE_COLUMNS.has(column) || column.endsWith('_hash') || column.includes('secret') || column.endsWith('_token');
}

function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}


function isForeignKeyViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === '23503';
}
