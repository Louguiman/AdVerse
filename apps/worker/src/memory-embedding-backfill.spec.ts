import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  AGENT_MEMORY_EMBEDDING_DIMENSIONS,
  AGENT_MEMORY_EMBEDDING_MODEL,
  AppDataSource,
  createLocalHashEmbedding,
  vectorToPgVectorLiteral,
} from '@adverse/database';
import { backfillMemoryEmbeddings } from './memory-embedding-backfill';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Embeddings ${slug}`, slug],
  );
  return workspaceId;
}

async function insertVersion(workspaceId: string, key: string, content: string, withEmbedding: boolean): Promise<{ itemId: string; version: number }> {
  const itemId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_memory_items (id,workspace_id,key,content,content_hash,status,metadata,provenance)
     VALUES ($1,$2,$3,$4,$5,'active','{}'::jsonb,'{}'::jsonb)`,
    [itemId, workspaceId, key, content, `hash-${itemId.slice(0, 8)}`],
  );
  await AppDataSource.query(
    `INSERT INTO agent_memory_versions (workspace_id,item_id,version,kind,content,content_hash,sensitivity,metadata,provenance)
     VALUES ($1,$2,1,'fact',$3,$4,'internal','{}'::jsonb,'{}'::jsonb)`,
    [workspaceId, itemId, content, `hash-${itemId.slice(0, 8)}`],
  );
  if (withEmbedding) {
    await AppDataSource.query(
      `INSERT INTO agent_memory_embeddings (workspace_id,item_id,version,model,dimensions,embedding)
       VALUES ($1,$2,1,$3,$4,$5::vector)`,
      [
        workspaceId,
        itemId,
        AGENT_MEMORY_EMBEDDING_MODEL,
        AGENT_MEMORY_EMBEDDING_DIMENSIONS,
        vectorToPgVectorLiteral(createLocalHashEmbedding(content)),
      ],
    );
  }
  return { itemId, version: 1 };
}

async function countEmbeddings(workspaceId: string, itemId: string): Promise<number> {
  const rows = await AppDataSource.query(
    `SELECT COUNT(*)::int AS count FROM agent_memory_embeddings WHERE workspace_id = $1 AND item_id = $2`,
    [workspaceId, itemId],
  );
  return extractCount(rows);
}

function extractCount(result: unknown): number {
  if (Array.isArray(result) && Array.isArray(result[0])) return (result[0] as Array<{ count: number }>)[0]?.count ?? 0;
  if (Array.isArray(result)) return (result as Array<{ count: number }>)[0]?.count ?? 0;
  return 0;
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`backfill-${randomUUID().slice(0, 8)}`);
  const otherWorkspaceId = await insertWorkspace(`backfill-other-${randomUUID().slice(0, 8)}`);
  try {
    const missing = await insertVersion(workspaceId, `missing-${randomUUID().slice(0, 8)}`, 'market signals and costs', false);
    const existing = await insertVersion(workspaceId, `existing-${randomUUID().slice(0, 8)}`, 'cost transparency', true);
    const other = await insertVersion(otherWorkspaceId, `other-${randomUUID().slice(0, 8)}`, 'unrelated note', false);

    const dryRun = await backfillMemoryEmbeddings({ workspaceId, dryRun: true });
    assert.equal(dryRun.scanned, 1);
    assert.equal(dryRun.inserted, 0);
    assert.equal(dryRun.skipped, 1);
    assert.equal(await countEmbeddings(workspaceId, missing.itemId), 0);

    const result = await backfillMemoryEmbeddings({ workspaceId });
    assert.equal(result.scanned, 1);
    assert.equal(result.inserted, 1);
    assert.equal(result.skipped, 0);
    assert.equal(await countEmbeddings(workspaceId, missing.itemId), 1);
    assert.equal(await countEmbeddings(workspaceId, existing.itemId), 1);
    assert.equal(await countEmbeddings(otherWorkspaceId, other.itemId), 0);

    const repeat = await backfillMemoryEmbeddings({ workspaceId });
    assert.equal(repeat.scanned, 0);
    assert.equal(repeat.inserted, 0);
    console.log('memory embedding backfill spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceId, otherWorkspaceId]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
