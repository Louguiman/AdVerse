import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { backfillUsageCosts } from './usage-cost-backfill';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Usage cost ${slug}`, slug],
  );
  return workspaceId;
}

async function insertRun(workspaceId: string): Promise<string> {
  const definitionId = randomUUID();
  const versionId = randomUUID();
  const runId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_definitions (id,workspace_id,key,name,status) VALUES ($1,$2,$3,$4,'active')`,
    [definitionId, workspaceId, `usage-cost-${definitionId.slice(0, 8)}`, 'usage cost test'],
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

async function insertUsage(workspaceId: string, runId: string, provider: string, model: string, inputTokens: number, outputTokens: number, costMicrosUsd: number): Promise<string> {
  const id = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_run_usage (id,workspace_id,run_id,provider,model,input_tokens,output_tokens,cost_micros_usd,metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'{}'::jsonb)`,
    [id, workspaceId, runId, provider, model, inputTokens, outputTokens, costMicrosUsd],
  );
  return id;
}

async function readCost(id: string): Promise<string> {
  const rows = await AppDataSource.query('SELECT cost_micros_usd::text AS cost FROM agent_run_usage WHERE id = $1', [id]);
  return rows[0]?.cost ?? 'missing';
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`backfill-${randomUUID().slice(0, 8)}`);
  const otherWorkspaceId = await insertWorkspace(`backfill-other-${randomUUID().slice(0, 8)}`);
  try {
    const runId = await insertRun(workspaceId);
    const otherRunId = await insertRun(otherWorkspaceId);
    const paid = await insertUsage(workspaceId, runId, 'openrouter', 'openai/gpt-4o-mini', 1000, 1000, 0);
    const mock = await insertUsage(workspaceId, runId, 'mock', 'mock-v1', 100, 100, 0);
    const unknown = await insertUsage(workspaceId, runId, 'openrouter', 'unknown-model', 100, 100, 0);
    const priced = await insertUsage(workspaceId, runId, 'openrouter', 'openai/gpt-4o-mini', 100, 100, 999);
    const other = await insertUsage(otherWorkspaceId, otherRunId, 'openrouter', 'openai/gpt-4o-mini', 1000, 1000, 0);

    const dryRun = await backfillUsageCosts({ workspaceId, dryRun: true });
    assert.equal(dryRun.scanned, 3);
    assert.equal(dryRun.updated, 0);
    assert.equal(dryRun.skipped, 3);
    assert.equal(await readCost(paid), '0');

    const result = await backfillUsageCosts({ workspaceId });
    assert.equal(result.scanned, 3);
    assert.equal(result.updated, 1);
    assert.equal(result.skipped, 2);
    assert.equal(await readCost(paid), '750');
    assert.equal(await readCost(mock), '0');
    assert.equal(await readCost(unknown), '0');
    assert.equal(await readCost(priced), '999');
    assert.equal(await readCost(other), '0');

    const repeat = await backfillUsageCosts({ workspaceId });
    assert.equal(repeat.scanned, 2);
    assert.equal(repeat.updated, 0);
    assert.equal(repeat.skipped, 2);
    console.log('usage cost backfill spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceId, otherWorkspaceId]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
