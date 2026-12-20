import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  ApiKey,
  ApiKeyStatus,
  AppDataSource,
  DataExportRequest,
  DataExportStatus,
  withWorkspaceContext,
} from '@adverse/database';
import { handleComplianceOutboxEvent } from './compliance';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, 'Compliance Spec', `compliance-${workspaceId.slice(0, 8)}`],
  );
  try {
    const exportId = randomUUID();
    const keyId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (manager) => {
      await manager.getRepository(ApiKey).insert({
        id: keyId,
        workspaceId,
        name: 'Spec Key',
        keyPrefix: 'adv_spec_key',
        keyHash: 'a'.repeat(64),
        scopes: ['workspace.read'],
        status: ApiKeyStatus.ACTIVE,
        expiresAt: null,
        lastUsedAt: null,
        createdBy: null,
        revokedAt: null,
        metadata: {},
      } as any);
      await manager.getRepository(DataExportRequest).insert({
        id: exportId,
        workspaceId,
        requestedBy: null,
        status: DataExportStatus.REQUESTED,
        format: 'json',
        result: null,
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        expiresAt: null,
        metadata: {},
      } as any);
    });

    const result = await handleComplianceOutboxEvent({
      eventType: 'compliance.export_requested',
      workspaceId,
      aggregateId: exportId,
      payload: { workspaceId, exportId },
    });
    assert.equal(result.outcome, 'completed');
    const row = (await AppDataSource.query(`SELECT status, result FROM data_export_requests WHERE id=$1`, [exportId]))[0] as {
      status: string;
      result: { tables: Record<string, { rows: Array<Record<string, unknown>> }> };
    };
    assert.equal(row.status, 'completed');
    assert.equal(row.result.tables.api_keys.rows[0].key_hash, '[redacted]');

    const again = await handleComplianceOutboxEvent({
      eventType: 'compliance.export_requested',
      workspaceId,
      aggregateId: exportId,
      payload: { workspaceId, exportId },
    });
    assert.equal(again.outcome, 'already_processed');
  } finally {
    await AppDataSource.query(`DELETE FROM workspaces WHERE id=$1`, [workspaceId]);
  }
  console.log('compliance worker spec: OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
