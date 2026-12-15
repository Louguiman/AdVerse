import {
  AGENT_MEMORY_EMBEDDING_DIMENSIONS,
  AGENT_MEMORY_EMBEDDING_MODEL,
  AppDataSource,
  createLocalHashEmbedding,
  vectorToPgVectorLiteral,
  withWorkspaceContext,
} from '@adverse/database';

export interface BackfillMemoryEmbeddingsOptions {
  workspaceId?: string;
  since?: Date;
  limit?: number;
  dryRun?: boolean;
}

export interface BackfillMemoryEmbeddingsResult {
  scanned: number;
  inserted: number;
  skipped: number;
}

interface CandidateRow {
  workspace_id: string;
  item_id: string;
  version: number;
  content: string;
}

function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as T[];
  if (Array.isArray(result)) return result as T[];
  return [];
}

export async function backfillMemoryEmbeddings(options: BackfillMemoryEmbeddingsOptions = {}): Promise<BackfillMemoryEmbeddingsResult> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
  const candidates = extractRows<CandidateRow>(await AppDataSource.query(
    `SELECT v.workspace_id, v.item_id, v.version, v.content
     FROM agent_memory_versions v
     LEFT JOIN agent_memory_embeddings e
       ON e.workspace_id = v.workspace_id
      AND e.item_id = v.item_id
      AND e.version = v.version
      AND e.model = $1
     WHERE v.deleted_at IS NULL
       AND e.id IS NULL
       AND ($2::uuid IS NULL OR v.workspace_id = $2::uuid)
       AND ($3::timestamptz IS NULL OR v.created_at >= $3::timestamptz)
     ORDER BY v.created_at ASC
     LIMIT $4`,
    [AGENT_MEMORY_EMBEDDING_MODEL, options.workspaceId ?? null, options.since ?? null, limit],
  ));

  let inserted = 0;
  for (const candidate of candidates) {
    if (options.dryRun) continue;
    const result = await withWorkspaceContext(AppDataSource, { workspaceId: candidate.workspace_id }, async (manager) => {
      return extractRows<{ id: string }>(await manager.query(
        `INSERT INTO agent_memory_embeddings (workspace_id,item_id,version,model,dimensions,embedding)
         VALUES ($1,$2,$3,$4,$5,$6::vector)
         ON CONFLICT (workspace_id,item_id,version,model) DO NOTHING
         RETURNING id`,
        [
          candidate.workspace_id,
          candidate.item_id,
          candidate.version,
          AGENT_MEMORY_EMBEDDING_MODEL,
          AGENT_MEMORY_EMBEDDING_DIMENSIONS,
          vectorToPgVectorLiteral(createLocalHashEmbedding(candidate.content)),
        ],
      ));
    });
    inserted += result.length;
  }

  return { scanned: candidates.length, inserted, skipped: candidates.length - inserted };
}
