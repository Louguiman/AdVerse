import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { reconcileUsage } from './usage-reconciler';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Usage ${slug}`, slug],
  );
  return workspaceId;
}

async function insertVersion(workspaceId: string, key: string): Promise<string> {
  const definitionId = randomUUID();
  const versionId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_definitions (id,workspace_id,key,name,status) VALUES ($1,$2,$3,$4,'active')`,
    [definitionId, workspaceId, key, key],
  );
  await AppDataSource.query(
    `INSERT INTO agent_versions (id,workspace_id,agent_definition_id,version,status,objective,instructions)
     VALUES ($1,$2,$3,1,'active','test','test')`,
    [versionId, workspaceId, definitionId],
  );
  return versionId;
}

async function insertRun(workspaceId: string, versionId: string, status: string): Promise<string> {
  const runId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_runs (id,workspace_id,agent_version_id,status,trigger,input)
     VALUES ($1,$2,$3,$4,'manual','{}'::jsonb)`,
    [runId, workspaceId, versionId, status],
  );
  return runId;
}

async function insertUsage(workspaceId: string, runId: string, inputTokens: number, outputTokens: number, costMicrosUsd: number) {
  await AppDataSource.query(
    `INSERT INTO agent_run_usage (workspace_id,run_id,provider,model,input_tokens,output_tokens,cost_micros_usd,metadata)
     VALUES ($1,$2,'mock','usage-test',$3,$4,$5,'{}'::jsonb)`,
    [workspaceId, runId, inputTokens, outputTokens, costMicrosUsd],
  );
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`usage-${randomUUID().slice(0, 8)}`);
  const otherWorkspaceId = await insertWorkspace(`usage-other-${randomUUID().slice(0, 8)}`);
  try {
    const versionId = await insertVersion(workspaceId, `usage-${randomUUID().slice(0, 8)}`);
    const otherVersionId = await insertVersion(otherWorkspaceId, `usage-other-${randomUUID().slice(0, 8)}`);
    const missingRun = await insertRun(workspaceId, versionId, 'succeeded');
    const zeroRun = await insertRun(workspaceId, versionId, 'failed');
    const duplicateRun = await insertRun(workspaceId, versionId, 'succeeded');
    const healthyRun = await insertRun(workspaceId, versionId, 'succeeded');
    const otherRun = await insertRun(otherWorkspaceId, otherVersionId, 'succeeded');
    await insertUsage(workspaceId, zeroRun, 0, 0, 0);
    await insertUsage(workspaceId, duplicateRun, 25, 15, 1200);
    await insertUsage(workspaceId, duplicateRun, 25, 15, 1200);
    await insertUsage(workspaceId, healthyRun, 40, 20, 2400);

    const report = await reconcileUsage({
      workspaceId,
      since: new Date(Date.now() - 60 * 60 * 1000),
      limit: 50,
    });

    assert.equal(report.scannedRuns, 4);
    assert.deepEqual(report.missingUsage.map((issue) => issue.runId), [missingRun]);
    assert.deepEqual(report.zeroUsage.map((issue) => issue.runId), [zeroRun]);
    assert.equal(report.duplicateUsage.length, 1);
    assert.equal(report.duplicateUsage[0].runId, duplicateRun);
    assert.equal(report.duplicateUsage[0].occurrences, 2);
    assert.equal(report.duplicateUsage[0].costMicrosUsd, '1200');
    assert.ok(!report.missingUsage.some((issue) => issue.runId === healthyRun || issue.runId === otherRun));
    assert.ok(!report.zeroUsage.some((issue) => issue.runId === healthyRun || issue.runId === otherRun));
    assert.ok(!report.duplicateUsage.some((issue) => issue.runId === healthyRun || issue.runId === otherRun));

    console.log('usage reconciler spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceId, otherWorkspaceId]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
