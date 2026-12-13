import { AppDataSource, AgentRun, WorkflowRun, withWorkspaceContext } from '@adverse/database';
import { executeAgentRun } from '@adverse/agent-runtime';

export async function handleAgentRunRequested(params: { workspaceId: string; runId: string; idempotencyKey?: string }) {
  let result: unknown;
  let runError: unknown;
  try {
    result = await executeAgentRun({ dataSource: AppDataSource, workspaceId: params.workspaceId, runId: params.runId });
  } catch (e) {
    runError = e;
  }

  // Bridge workflow-waiting runs: when a workflow paused for an agent run, resume/fail it after terminal agent state.
  try {
    await withWorkspaceContext(AppDataSource, { workspaceId: params.workspaceId }, async (m) => {
      const agentRun = await m.getRepository(AgentRun).findOne({ where: { id: params.runId } as any });
      const meta = ((agentRun as any)?.metadata ?? {}) as Record<string, unknown>;
      const workflowRunId = typeof meta.workflowRunId === 'string' ? meta.workflowRunId : null;
      if (!workflowRunId) return;
      const wf = await m.getRepository(WorkflowRun).findOne({ where: { id: workflowRunId } as any });
      if (!wf || String((wf as any).status) !== 'waiting') return;
      const agentStatus = String((agentRun as any)?.status ?? '');
      if (agentStatus === 'succeeded') {
        await m.getRepository(WorkflowRun).update({ id: workflowRunId } as any, { status: 'queued', error: null, finishedAt: null, output: { ...(((wf as any).output ?? {}) as object), agentRunStatus: agentStatus } } as any);
        await m.query(`INSERT INTO outbox_events (workspace_id, event_type, aggregate_type, aggregate_id, payload) VALUES ($1,$2,$3,$4,$5::jsonb)`, [params.workspaceId, 'workflow.run_requested', 'workflow_run', workflowRunId, JSON.stringify({ workspaceId: params.workspaceId, workflowRunId, resumedFromAgentRunId: params.runId })]);
      } else if (agentStatus === 'failed' || agentStatus === 'cancelled') {
        await m.getRepository(WorkflowRun).update({ id: workflowRunId } as any, { status: 'failed', error: `agent run ${params.runId} ${agentStatus}`, finishedAt: new Date(), output: { ...(((wf as any).output ?? {}) as object), agentRunStatus: agentStatus } } as any);
      }
    });
  } catch (e) {
    console.error('[agent.run] workflow resume bridge failed', e);
  }

  if (runError) throw runError;
  return result;
}
