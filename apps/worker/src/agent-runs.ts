import { AppDataSource } from '@adverse/database';
import { executeAgentRun } from '@adverse/agent-runtime';

export async function handleAgentRunRequested(params: { workspaceId: string; runId: string; idempotencyKey?: string }) {
  return executeAgentRun({ dataSource: AppDataSource, workspaceId: params.workspaceId, runId: params.runId });
}
