import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { cleanupDuplicateUsage } from './usage-duplicate-cleanup';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Duplicate usage ${slug}`, slug],
  );
  return workspaceId;
}

async function insertRun(workspaceId: string): Promise<string> {
  const definitionId = randomUUID();
  const versionId = randomUUID();
  const runId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_definitions (id,workspace_id,key,name,status) VALUES ($1,$2,$3,$4,'active')`,
    [definitionId, workspaceId, `duplicate-${definitionId.slice(0, 8)}`, 'duplicate usage test'],
  );
  await AppDataSource.query(
    `INSERT INTO agent_versions (id,workspace_id,agent_definition_id,version,status,objective,instructions)
     VALUES ($1,$2,$3,1,'active','test','test')`,
    [versionId, workspaceId, definitionId],
  );
  await AppDataSource.query(
    `INSERT INTO agent_runs (id,workspace_id,agent_version_id,status,trigger,input)
     VALUES ($1,$2,$3,'succeeded','manual','{}'::jsonb)`,
    [runId, workspaceId, versionId],
  );
  return runId;
}

async function insertUsage(workspaceId: string, runId: string, costMicrosUsd: number) {
  await AppDataSource.query(
    `INSERT INTO agent_run_usage (workspace_id,run_id,provider,model,input_tokens,output_tokens,cost_micros_usd,metadata)
     VALUES ($1,$2,'openrouter','openai/gpt-4o-mini',100,100,$3,'{}'::jsonb)`,
    [workspaceId, runId, costMicrosUsd],
  );
}

async function liveCount(workspaceId: string, runId: string): Promise<number> {
  const rows = await AppDataSource.query(
    `SELECT COUNT(*)::int AS count FROM agent_run_usage WHERE workspace_id = $1 AND run_id = $2 AND deleted_at IS NULL`,
    [workspaceId, runId],
  );
  if (Array.isArray(rows) && Array.isArray(rows[0])) return (rows[0] as Array<{ count: number }>)[0]?.count ?? 0;
  return (rows as Array<{ count: number }>)[0]?.count ?? 0;
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`cleanup-${randomUUID().slice(0, 8)}`);
  const otherWorkspaceId = await insertWorkspace(`cleanup-other-${randomUUID().slice(0, 8)}`);
  try {
    const duplicateRun = await insertRun(workspaceId);
    const uniqueRun = await insertRun(workspaceId);
    const otherRun = await insertRun(otherWorkspaceId);
    await insertUsage(workspaceId, duplicateRun, 75);
    await insertUsage(workspaceId, duplicateRun, 75);
    await insertUsage(workspaceId, duplicateRun, 75);
    await insertUsage(workspaceId, uniqueRun, 90);
    await insertUsage(otherWorkspaceId, otherRun, 75);
    await insertUsage(otherWorkspaceId, otherRun, 75);

    const dryRun = await cleanupDuplicateUsage({ workspaceId, dryRun: true });
    assert.equal(dryRun.groups, 1);
    assert.equal(dryRun.deleted, 0);
    assert.equal(await liveCount(workspaceId, duplicateRun), 3);

    const result = await cleanupDuplicateUsage({ workspaceId, dryRun: false });
    assert.equal(result.groups, 1);
    assert.equal(result.deleted, 2);
    assert.equal(await liveCount(workspaceId, duplicateRun), 1);
    assert.equal(await liveCount(workspaceId, uniqueRun), 1);
    assert.equal(await liveCount(otherWorkspaceId, otherRun), 2);

    const repeat = await cleanupDuplicateUsage({ workspaceId, dryRun: false });
    assert.equal(repeat.groups, 0);
    assert.equal(repeat.deleted, 0);
    console.log('duplicate usage cleanup spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceId, otherWorkspaceId]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
