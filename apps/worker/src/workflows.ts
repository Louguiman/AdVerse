import { AppDataSource, AuditLog, OutboxEvent, WorkflowCheckpoint, WorkflowDefinition, WorkflowRun, withWorkspaceContext } from '@adverse/database';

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
      await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: nextSeq, nodeKey: 'execute', state: { refs: { definitionId: (def as any).id, runId: workflowRunId } }, metadata: { graphKey: (def as any).graphKey } } as any);

      // Minimal deterministic v1 graph: validate input refs and complete. (LangGraph checkpointer integration comes next.)
      const output = { ok: true, graphKey: (def as any).graphKey, node: 'complete', refs: { definitionId: (def as any).id } };
      await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: nextSeq + 1, nodeKey: 'complete', state: { outputRef: { runId: workflowRunId } }, metadata: { completed: true } } as any);
      await runRepo.update({ id: workflowRunId } as any, { status: 'succeeded', currentNode: 'complete', output, finishedAt: new Date(), error: null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.succeeded', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { graphKey: (def as any).graphKey } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_succeeded', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId } as any } as any);
      return { workflowRunId, status: 'succeeded' };
    } catch (e: any) {
      const err = e?.message ?? String(e);
      await runRepo.update({ id: workflowRunId } as any, { status: 'failed', error: err, finishedAt: new Date() } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.failed', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { error: err.slice(0, 500) } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_failed', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, error: err.slice(0, 1000) } as any } as any);
      throw e;
    }
  });
}
