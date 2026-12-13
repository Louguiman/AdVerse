import { AIGateway, InMemoryBudgetGuard, createAdaptersFromEnv, DEFAULT_REGISTRY } from '@adverse/ai-gateway';
import { AgentRun, AgentRunStatus, AgentRunStepStatus, AgentMessageRole, AgentVersion, AgentDefinition, AgentModelPolicy, AgentRunStep, AgentRunMessage, AgentRunUsage, AgentRunEvidence, AuditLog, OutboxEvent, withWorkspaceContext } from '@adverse/database';
export type RunDataSource = any;

function asText(input: unknown): string {
  if (typeof input === 'string') return input;
  try { return JSON.stringify(input ?? {}); } catch { return String(input ?? ''); }
}

export interface RunAgentParams {
  dataSource: any;
  workspaceId: string;
  runId: string;
  timeoutMs?: number;
  maxCostMicrosUsd?: number;
}

export async function executeAgentRun(params: RunAgentParams) {
  const { dataSource, workspaceId, runId } = params;
  const maxMs = params.timeoutMs ?? Number(process.env.AGENT_RUN_TIMEOUT_MS ?? 30000);
  const startedAt = Date.now();
  return withWorkspaceContext(dataSource as any, { workspaceId }, async (m: any) => {
    const runRepo = m.getRepository(AgentRun);
    const run = await runRepo.findOne({ where: { id: runId } as any });
    if (!run) throw new Error(`Agent run not found: ${runId}`);
    const status = String((run as any).status);
    if (['succeeded', 'failed', 'cancelled'].includes(status)) return { runId, skipped: true, status };
    if (Date.now() - startedAt > maxMs) throw new Error('agent run timeout before start');

    const fresh = await runRepo.findOne({ where: { id: runId } as any });
    if (fresh && ['cancelled', 'succeeded', 'failed'].includes(String((fresh as any).status))) return { runId, skipped: true, status: String((fresh as any).status) };

    const version = await m.getRepository(AgentVersion).findOne({ where: { id: (run as any).agentVersionId } as any });
    if (!version) throw new Error(`Agent version not found for run ${runId}`);
    const def = (run as any).agentDefinitionId ? await m.getRepository(AgentDefinition).findOne({ where: { id: (run as any).agentDefinitionId } as any }) : null;
    const policy = (version as any).modelPolicyId ? await m.getRepository(AgentModelPolicy).findOne({ where: { id: (version as any).modelPolicyId } as any }) : null;
    const maxCostMicros = policy?.maxCostPerRun != null ? Math.round(Number((policy as any).maxCostPerRun) * 1_000_000) : (params.maxCostMicrosUsd ?? Number(process.env.AGENT_RUN_MAX_COST_MICROS_USD ?? 50_000));
    const maxOutputTokens = (policy as any)?.maxOutputTokens ?? undefined;
    const preferredModel = policy ? `${String((policy as any).provider ?? 'mock')}:${String((policy as any).model ?? 'mock-v1')}` : 'mock:mock-v1';
    const model = policy ? String((policy as any).model ?? 'mock-v1') : 'mock-v1';

    await runRepo.update({ id: runId } as any, { status: AgentRunStatus.RUNNING, startedAt: new Date(), error: null } as any);
    const step = await m.getRepository(AgentRunStep).save({
      workspaceId,
      runId,
      stepIndex: 0,
      type: 'llm.generate',
      name: 'initial_generation',
      status: AgentRunStepStatus.RUNNING,
      input: { goal: (run as any).goal ?? null, input: (run as any).input ?? {} },
      startedAt: new Date(),
    } as any);

    const system = `You are ${def ? String((def as any).name) : 'an ADVERSE agent'}. Objective: ${String((version as any).objective ?? '')}. Instructions: ${String((version as any).instructions ?? '')}`.slice(0, 6000);
    const user = asText((run as any).input ?? {});
    let seq = 0;
    const msgRepo = m.getRepository(AgentRunMessage);
    await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.SYSTEM, content: system, payload: {} } as any);
    await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.USER, content: user, payload: {} } as any);

    try {
      const gateway = new AIGateway({ adapters: createAdaptersFromEnv(process.env), registry: DEFAULT_REGISTRY, budget: new InMemoryBudgetGuard(BigInt(Math.max(0, maxCostMicros))), timeoutMs: maxMs });
      const result = await gateway.execute(
        {
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          ...(maxOutputTokens ? { maxOutputTokens: Number(maxOutputTokens) } : {}),
          metadata: { workspaceId, runId, agentVersionId: String((version as any).id) },
        },
        { task: String((run as any).goal ?? 'general'), preferredModels: [preferredModel] },
      );
      const content = result.response.content;
      await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.ASSISTANT, content: String(content), payload: { provider: result.response.provider, model: result.response.model } } as any);
      await m.getRepository(AgentRunUsage).save({
        workspaceId,
        runId,
        stepId: (step as any).id,
        provider: String(result.response.provider ?? 'unknown'),
        model: result.response.model ?? null,
        inputTokens: Number(result.response.usage?.inputTokens ?? 0),
        outputTokens: Number(result.response.usage?.outputTokens ?? 0),
        costMicrosUsd: String(result.cost?.totalMicros ?? '0'),
        metadata: { attempts: result.attempts, fallbackUsed: result.fallbackUsed },
      } as any);
      await m.getRepository(AgentRunEvidence).save({
        workspaceId,
        runId,
        stepId: (step as any).id,
        evidenceType: 'llm_output',
        refType: 'agent_version',
        refId: (version as any).id,
        payload: { provider: result.response.provider, model: result.response.model },
      } as any);
      const latest = await runRepo.findOne({ where: { id: runId } as any });
      if (latest && String((latest as any).status) === 'cancelled') {
        await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.SKIPPED, output: { text: String(content), note: 'run cancelled before commit' }, finishedAt: new Date() } as any);
        return { runId, status: 'cancelled' };
      }
      await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.SUCCEEDED, output: { text: String(content) }, finishedAt: new Date() } as any);
      await runRepo.update({ id: runId } as any, { status: AgentRunStatus.SUCCEEDED, output: { text: String(content) }, finishedAt: new Date(), error: null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.succeeded', resourceType: 'agent_run', resourceId: runId, metadata: { model: result.response.model, provider: result.response.provider } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_succeeded', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, agentDefinitionId: (run as any).agentDefinitionId ?? null, agentVersionId: (run as any).agentVersionId, model: result.response.model, provider: result.response.provider } as any } as any);
      return { runId, status: 'succeeded' };
    } catch (e: any) {
      const err = e?.message ?? String(e);
      await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.FAILED, error: err, finishedAt: new Date() } as any);
      await runRepo.update({ id: runId } as any, { status: AgentRunStatus.FAILED, error: err, finishedAt: new Date() } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.failed', resourceType: 'agent_run', resourceId: runId, metadata: { error: err.slice(0, 500) } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_failed', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, agentDefinitionId: (run as any).agentDefinitionId ?? null, agentVersionId: (run as any).agentVersionId, error: err.slice(0, 1000) } as any } as any);
      throw e;
    }
  });
}
