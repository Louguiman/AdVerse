import {
  AppDataSource,
  withWorkspaceContext,
} from '@adverse/database';
import {
  BaseCheckpointSaver,
  type Checkpoint,
  type CheckpointMetadata,
  type CheckpointTuple,
} from '@langchain/langgraph';

type SaverConfig = Parameters<BaseCheckpointSaver['getTuple']>[0];
type ChannelVersions = Parameters<BaseCheckpointSaver['put']>[3];
type PendingWrite = Parameters<BaseCheckpointSaver['putWrites']>[1][number];
type ListOptions = Parameters<BaseCheckpointSaver['list']>[1];
type StoredPendingWrite = [string, string, unknown];

interface StoredBlob {
  checkpoint: Checkpoint;
  metadata: CheckpointMetadata;
  newVersions: ChannelVersions;
  pendingWrites: StoredPendingWrite[];
}

interface StoredRow {
  id: string;
  sequence: number;
  node_key: string | null;
  state: StoredBlob;
  metadata: Record<string, unknown>;
}

function configValues(config: SaverConfig) {
  const configurable = (config.configurable ?? {}) as Record<string, unknown>;
  const threadId = configurable.thread_id ? String(configurable.thread_id) : '';
  return {
    threadId,
    runId: configurable.workflow_run_id ? String(configurable.workflow_run_id) : threadId,
    checkpointId: configurable.checkpoint_id ? String(configurable.checkpoint_id) : undefined,
  };
}

function tupleConfig(threadId: string, runId: string, checkpointId: string, workspaceId: string): SaverConfig {
  return { configurable: { thread_id: threadId, workflow_run_id: runId, checkpoint_id: checkpointId, workspaceId } };
}

export class PostgresWorkflowCheckpointer extends BaseCheckpointSaver<number> {
  constructor(private readonly workspaceId: string) {
    super();
  }

  private async loadRow(threadId: string, runId: string, checkpointId?: string): Promise<StoredRow | undefined> {
    return withWorkspaceContext(AppDataSource, { workspaceId: this.workspaceId }, async (m) => {
      const params: unknown[] = [this.workspaceId, runId, threadId];
      let where = `workspace_id = $1 AND run_id = $2 AND metadata->>'threadId' = $3 AND metadata->>'saver' = 'langgraph'`;
      if (checkpointId) {
        params.push(checkpointId);
        where += ` AND id = $3`;
      }
      params.push(1);
      const rows = await m.query(
        `SELECT id, sequence, node_key, state, metadata FROM workflow_checkpoints WHERE ${where} ORDER BY sequence DESC LIMIT $${params.length}`,
        params,
      );
      return rows?.[0] as StoredRow | undefined;
    });
  }

  private toTuple(threadId: string, runId: string, row: StoredRow): CheckpointTuple {
    const metadata = row.state.metadata ?? row.metadata;
    const parents = metadata?.parents ?? {};
    const firstParent = Object.values(parents)[0];
    return {
      config: tupleConfig(threadId, runId, row.id, this.workspaceId),
      checkpoint: row.state.checkpoint,
      metadata,
      parentConfig: typeof firstParent === 'string'
        ? tupleConfig(threadId, runId, firstParent, this.workspaceId)
        : undefined,
      pendingWrites: (row.state.pendingWrites ?? []).map((write) => [write[0], write[1], write[2]]),
    } as CheckpointTuple;
  }

  async latestCheckpointId(threadId: string, runId = threadId): Promise<string | undefined> {
    return (await this.loadRow(threadId, runId))?.id;
  }

  async getTuple(config: SaverConfig): Promise<CheckpointTuple | undefined> {
    const { threadId, runId, checkpointId } = configValues(config);
    if (!threadId) return undefined;
    const row = await this.loadRow(threadId, runId, checkpointId);
    return row ? this.toTuple(threadId, runId, row) : undefined;
  }

  async *list(config: SaverConfig, options?: ListOptions): AsyncGenerator<CheckpointTuple> {
    const { threadId, runId } = configValues(config);
    if (!threadId) return;
    const { checkpointId: beforeId } = configValues(options?.before ?? {});
    const rows = await withWorkspaceContext(AppDataSource, { workspaceId: this.workspaceId }, async (m) => {
      const params: unknown[] = [this.workspaceId, runId, threadId];
      let where = `workspace_id = $1 AND run_id = $2 AND metadata->>'threadId' = $3 AND metadata->>'saver' = 'langgraph'`;
      if (beforeId) {
        const before = await m.query(
          `SELECT sequence FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2 AND id = $3 AND metadata->>'threadId' = $4 AND metadata->>'saver' = 'langgraph' LIMIT 1`,
          [this.workspaceId, runId, beforeId, threadId],
        );
        if (!before?.[0]) return [];
        params.push(Number(before[0].sequence));
        where += ` AND sequence < $${params.length}`;
      }
      params.push(Math.max(1, Math.min(Number(options?.limit ?? 100), 1000)));
      const result = await m.query(
        `SELECT id, sequence, node_key, state, metadata FROM workflow_checkpoints WHERE ${where} ORDER BY sequence DESC LIMIT $${params.length}`,
        params,
      );
      return result as StoredRow[];
    });
    for (const row of rows) {
      if (!options?.filter || Object.entries(options.filter).every(([key, value]) => row.metadata[key] === value)) {
        yield this.toTuple(threadId, runId, row);
      }
    }
  }

  async put(
    config: SaverConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    newVersions: ChannelVersions,
  ): Promise<SaverConfig> {
    const { threadId, runId } = configValues(config);
    if (!threadId) throw new Error('thread_id is required for workflow checkpointing');
    const blob: StoredBlob = { checkpoint, metadata, newVersions, pendingWrites: [] };
    await withWorkspaceContext(AppDataSource, { workspaceId: this.workspaceId }, async (m) => {
      const seqRows = await m.query(
        `SELECT COALESCE(MAX(sequence), -1) AS max_seq FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2`,
        [this.workspaceId, runId],
      );
      const sequence = Number(seqRows?.[0]?.max_seq ?? -1) + 1;
      await m.query(
        `INSERT INTO workflow_checkpoints (id, workspace_id, run_id, sequence, node_key, state, metadata)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)
         ON CONFLICT (workspace_id, id) DO UPDATE SET state = EXCLUDED.state, metadata = EXCLUDED.metadata`,
        [
          checkpoint.id,
          this.workspaceId,
          runId,
          sequence,
          `langgraph:${metadata.source}:${metadata.step}`,
          JSON.stringify(blob),
          JSON.stringify({ saver: 'langgraph', source: metadata.source, step: metadata.step, threadId }),
        ],
      );
    });
    return tupleConfig(threadId, runId, checkpoint.id, this.workspaceId);
  }

  async putWrites(config: SaverConfig, writes: PendingWrite[], taskId: string): Promise<void> {
    const { threadId, runId, checkpointId } = configValues(config);
    if (!threadId) throw new Error('thread_id is required for workflow checkpointing');
    const id = checkpointId ?? (await this.loadRow(threadId, runId))?.id;
    if (!id) return;
    const tuples = writes.map((write) => [taskId, write[0], write[1]]);
    await withWorkspaceContext(AppDataSource, { workspaceId: this.workspaceId }, async (m) => {
      await m.query(
        `UPDATE workflow_checkpoints
         SET state = jsonb_set(state, '{pendingWrites}', COALESCE(state->'pendingWrites', '[]'::jsonb) || $3::jsonb, true)
         WHERE workspace_id = $1 AND id = $2 AND metadata->>'saver' = 'langgraph'`,
        [this.workspaceId, id, JSON.stringify(tuples)],
      );
    });
  }

  async deleteThread(threadId: string): Promise<void> {
    await withWorkspaceContext(AppDataSource, { workspaceId: this.workspaceId }, async (m) => {
      await m.query(
        `DELETE FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2 AND metadata->>'saver' = 'langgraph'`,
        [this.workspaceId, threadId],
      );
    });
  }
}
