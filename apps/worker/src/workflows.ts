import { AppDataSource, AuditLog, OutboxEvent, WorkflowCheckpoint, WorkflowDefinition, WorkflowRun, withWorkspaceContext } from '@adverse/database';

const GRAPH_NODES: Record<string, string[]> = {
  'opportunity-discovery': ['start', 'collect_signals', 'cluster_keywords', 'score_opportunities', 'complete'],
  'content-research': ['start', 'gather_sources', 'draft_brief', 'complete'],
  'content-quality': ['start', 'quality_checks', 'recommendations', 'complete'],
};

function nodesForGraph(graphKey: string): string[] {
  return GRAPH_NODES[graphKey] ?? ['start', 'execute', 'complete'];
}

export async function handleWorkflowRunRequested(params: { workspaceId: string; workflowRunId: string }) {
  const { workspaceId, workflowRunId } = params;
  return withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
    const runRepo = m.getRepository(WorkflowRun);
    const run = await runRepo.findOne({ where: { id: workflowRunId } as any });
    if (!run) throw new Error(`Workflow run not found: ${workflowRunId}`);
    const status = String((run as any).status);
    if (['succeeded', 'failed', 'cancelled'].includes(status)) return { workflowRunId, skipped: true, status };

    const def = await m.getRepository(WorkflowDefinition).findOne({ where: { id: (run as any).definitionId } as any });
    if (!def) throw new Error('Workflow definition not found');

    await runRepo.update({ id: workflowRunId } as any, { status: 'running', startedAt: new Date(), currentNode: 'execute', error: null } as any);
    const seqRows = await m.query(`SELECT COALESCE(MAX(sequence), -1) AS max_seq FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, workflowRunId]);
    const nextSeq = Number(seqRows?.[0]?.max_seq ?? -1) + 1;
    try {
      const graphKey = String((def as any).graphKey ?? 'default');
      const nodes = nodesForGraph(graphKey);
      const existing = await m.query(`SELECT node_key FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2 ORDER BY sequence ASC`, [workspaceId, workflowRunId]);
      const done = new Set((existing as Array<{ node_key: string | null }>).map((r) => r.node_key).filter(Boolean));
      let seq = nextSeq;
      let lastNode = (run as any).currentNode ?? 'start';
      for (const node of nodes) {
        if (done.has(node)) continue;
        const fresh = await runRepo.findOne({ where: { id: workflowRunId } as any });
        if (fresh && String((fresh as any).status) === 'cancelled') return { workflowRunId, status: 'cancelled', skipped: true };
        await runRepo.update({ id: workflowRunId } as any, { currentNode: node } as any);
        await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: seq++, nodeKey: node, state: { refs: { definitionId: (def as any).id, runId: workflowRunId }, node }, metadata: { graphKey, completed: node === 'complete' } } as any);
        lastNode = node;
      }
      const output = { ok: true, graphKey, node: lastNode, refs: { definitionId: (def as any).id } };
      await runRepo.update({ id: workflowRunId } as any, { status: 'succeeded', currentNode: lastNode, output, finishedAt: new Date(), error: null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.succeeded', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { graphKey } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_succeeded', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, graphKey } as any } as any);
      return { workflowRunId, status: 'succeeded', graphKey };
    } catch (e: any) {
      const err = e?.message ?? String(e);
      await runRepo.update({ id: workflowRunId } as any, { status: 'failed', error: err, finishedAt: new Date() } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.failed', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { error: err.slice(0, 500) } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_failed', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, error: err.slice(0, 1000) } as any } as any);
      throw e;
    }
  });
}
