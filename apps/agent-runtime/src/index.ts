import { AIGateway, InMemoryBudgetGuard, createAdaptersFromEnv, DEFAULT_REGISTRY } from '@adverse/ai-gateway';
import { createHash } from 'node:crypto';
import { AgentRun, AgentRunStatus, AgentRunStepStatus, AgentMessageRole, AgentVersion, AgentDefinition, AgentModelPolicy, AgentRunStep, AgentRunMessage, AgentRunUsage, AgentRunEvidence, AgentToolDefinition, AgentToolCall, AgentApproval, AgentApprovalEvent, AgentApprovalStatus, AgentOpsPolicy, AuditLog, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { assessUntrustedText, canExecuteToolNow, decimalUsdToMicros, defaultApprovalExpiryMinutes, evaluateAgentOpsRun } from '@adverse/agent-policy';
import { validateJsonSchema } from '@adverse/ai-gateway';
export type RunDataSource = any;

function asText(input: unknown): string {
  if (typeof input === 'string') return input;
  try { return JSON.stringify(input ?? {}); } catch { return String(input ?? ''); }
}

function startOfUtcDay(): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

async function readDailySpend(m: any, workspaceId: string) {
  const rows = await m.query(
    `SELECT provider, cost_micros_usd::text AS cost FROM agent_run_usage
     WHERE workspace_id = $1 AND created_at >= $2`,
    [workspaceId, startOfUtcDay()],
  ) as Array<{ provider: string | null; cost: string | null }>;
  let total = 0n;
  const byProvider: Record<string, bigint> = {};
  for (const row of rows) {
    const cost = BigInt(row.cost ?? '0');
    const provider = String(row.provider ?? 'unknown');
    total += cost;
    byProvider[provider] = (byProvider[provider] ?? 0n) + cost;
  }
  return { total, byProvider };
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
    const provider = policy ? String((policy as any).provider ?? 'unknown') : null;
    const opsRow = await m.getRepository(AgentOpsPolicy).findOne({ where: { workspaceId } as any });
    const spend = await readDailySpend(m, workspaceId);
    const decision = evaluateAgentOpsRun({
      policy: opsRow ? {
        runtimeEnabled: (opsRow as any).runtimeEnabled,
        workspaceKillSwitch: (opsRow as any).workspaceKillSwitch,
        agentKillSwitches: ((opsRow as any).agentKillSwitches ?? {}) as Record<string, boolean>,
        providerKillSwitches: ((opsRow as any).providerKillSwitches ?? {}) as Record<string, boolean>,
        dailyCostLimitMicrosUsd: (opsRow as any).dailyCostLimitMicrosUsd ?? null,
        providerDailyCostLimitsMicrosUsd: ((opsRow as any).providerDailyCostLimitsMicrosUsd ?? {}) as Record<string, string>,
        maxCostPerRunMicrosUsd: (opsRow as any).maxCostPerRunMicrosUsd ?? null,
        maxConcurrentRuns: (opsRow as any).maxConcurrentRuns ?? null,
      } : null,
      agentId: String((run as any).agentDefinitionId),
      provider,
      dailySpendMicrosUsd: spend.total,
      providerSpendMicrosUsd: provider ? (spend.byProvider[provider] ?? 0n) : 0n,
    });
    if (!decision.allowed) {
      const error = `agent run blocked: ${decision.reason}`;
      await runRepo.update({ id: runId } as any, { status: AgentRunStatus.FAILED, error, finishedAt: new Date() } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.blocked', resourceType: 'agent_run', resourceId: runId, metadata: { reason: decision.reason } } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_blocked', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, reason: decision.reason } } as any);
      return { runId, status: 'failed', error, blocked: true };
    }
    const budgetCandidates = [
      decimalUsdToMicros((policy as any)?.maxCostPerRun ?? null),
      BigInt(String(params.maxCostMicrosUsd ?? process.env.AGENT_RUN_MAX_COST_MICROS_USD ?? 50_000)),
      decision.remainingMicrosUsd,
    ].filter((value): value is bigint => value != null);
    const budgetMicros = budgetCandidates.reduce((lowest, value) => (value < lowest ? value : lowest));
    const maxOutputTokens = (policy as any)?.maxOutputTokens ?? undefined;
    const preferredModel = policy ? `${String((policy as any).provider ?? 'mock')}:${String((policy as any).model ?? 'mock-v1')}` : 'mock:mock-v1';
    const model = policy ? String((policy as any).model ?? 'mock-v1') : 'mock-v1';
    const maxSteps = Math.max(1, Number((version as any)?.definition?.maxSteps ?? process.env.AGENT_RUN_MAX_STEPS ?? 3));
    const allowedTools = new Set<string>(Array.isArray((version as any).toolKeys) ? (version as any).toolKeys : []);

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
    const inputAssessment = assessUntrustedText(`${String((run as any).goal ?? '')}\n${user}`, { maxLength: 12000 });
    let seq = 0;
    const msgRepo = m.getRepository(AgentRunMessage);
    await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.SYSTEM, content: system, payload: {} } as any);
    await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.USER, content: user, payload: { promptInjectionSuspected: inputAssessment.suspected, promptInjectionSignals: inputAssessment.signals } } as any);

    try {
      if (inputAssessment.suspected) {
        const err = `Prompt injection suspected in run input (${inputAssessment.signals.join(',')})`;
        await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.FAILED, error: err, finishedAt: new Date() } as any);
        await runRepo.update({ id: runId } as any, { status: AgentRunStatus.FAILED, error: err, finishedAt: new Date() } as any);
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.blocked_prompt_injection', resourceType: 'agent_run', resourceId: runId, metadata: { signals: inputAssessment.signals } as any } as any);
        await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_failed', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, agentDefinitionId: (run as any).agentDefinitionId ?? null, agentVersionId: (run as any).agentVersionId, error: err, reason: 'prompt_injection_suspected' } as any } as any);
        return { runId, status: 'failed', blocked: 'prompt_injection_suspected' };
      }
      const gateway = new AIGateway({ adapters: createAdaptersFromEnv(process.env), registry: DEFAULT_REGISTRY, budget: new InMemoryBudgetGuard(budgetMicros < 0n ? 0n : budgetMicros), timeoutMs: maxMs });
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
      const contentAssessment = assessUntrustedText(String(content), { maxLength: 8000 });
      await msgRepo.save({ workspaceId, runId, stepId: (step as any).id, sequence: seq++, role: AgentMessageRole.ASSISTANT, content: contentAssessment.sanitized, payload: { provider: result.response.provider, model: result.response.model, promptInjectionSuspected: contentAssessment.suspected, promptInjectionSignals: contentAssessment.signals } } as any);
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
        payload: { provider: result.response.provider, model: result.response.model, promptInjectionSuspected: contentAssessment.suspected, promptInjectionSignals: contentAssessment.signals },
      } as any);
      const toolCalls = await maybeExecuteDeclaredTool(m, { workspaceId, runId, stepId: (step as any).id, run, version, allowedTools, maxSteps });
      let finalContent = contentAssessment.suspected ? '[untrusted model output withheld]' : contentAssessment.sanitized;
      let finalToolCalls = toolCalls;
      if (toolCalls.length > 0 && toolCalls.every((c: any) => c?.status === 'succeeded') && maxSteps >= 2 && !contentAssessment.suspected) {
        const step2 = await m.getRepository(AgentRunStep).save({ workspaceId, runId, stepIndex: 1, type: 'llm.summarize_tool_result', name: 'tool_result_summary', status: AgentRunStepStatus.RUNNING, input: { toolCalls }, startedAt: new Date() } as any);
        const followup = await gateway.execute({
          model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
            { role: 'assistant', content: finalContent },
            { role: 'user', content: `Tool results (JSON): ${JSON.stringify(toolCalls).slice(0, 4000)}
Summarize outcome for the user.` },
          ],
          ...(maxOutputTokens ? { maxOutputTokens: Number(maxOutputTokens) } : {}),
          metadata: { workspaceId, runId, agentVersionId: String((version as any).id), step: '2' },
        }, { task: String((run as any).goal ?? 'general'), preferredModels: [preferredModel] });
        const followupAssessment = assessUntrustedText(String(followup.response.content), { maxLength: 8000 });
        finalContent = followupAssessment.suspected ? '[untrusted model output withheld]' : followupAssessment.sanitized;
        await msgRepo.save({ workspaceId, runId, stepId: (step2 as any).id, sequence: seq++, role: AgentMessageRole.ASSISTANT, content: finalContent, payload: { provider: followup.response.provider, model: followup.response.model, followup: true, promptInjectionSuspected: followupAssessment.suspected, promptInjectionSignals: followupAssessment.signals } } as any);
        await m.getRepository(AgentRunUsage).save({ workspaceId, runId, stepId: (step2 as any).id, provider: String(followup.response.provider ?? 'unknown'), model: followup.response.model ?? null, inputTokens: Number(followup.response.usage?.inputTokens ?? 0), outputTokens: Number(followup.response.usage?.outputTokens ?? 0), costMicrosUsd: String(followup.cost?.totalMicros ?? '0'), metadata: { attempts: followup.attempts, fallbackUsed: followup.fallbackUsed, followup: true } } as any);
        await m.getRepository(AgentRunStep).update({ id: (step2 as any).id } as any, { status: AgentRunStepStatus.SUCCEEDED, output: { text: String(finalContent) }, finishedAt: new Date() } as any);
      }
      const latest = await runRepo.findOne({ where: { id: runId } as any });
      if (latest && String((latest as any).status) === 'cancelled') {
        await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.SKIPPED, output: { text: String(finalContent), toolCalls: finalToolCalls, note: 'run cancelled before commit' }, finishedAt: new Date() } as any);
        return { runId, status: 'cancelled' };
      }
      const awaitingApproval = finalToolCalls.some((c: any) => c?.status === 'denied' && c?.error === 'APPROVAL_REQUIRED');
      if (awaitingApproval) {
        await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.SUCCEEDED, output: { text: String(finalContent), toolCalls: finalToolCalls }, finishedAt: new Date() } as any);
        await runRepo.update({ id: runId } as any, { status: AgentRunStatus.AWAITING_APPROVAL, output: { text: String(finalContent), toolCalls: finalToolCalls, awaitingApproval: true }, finishedAt: null, error: null } as any);
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.awaiting_approval', resourceType: 'agent_run', resourceId: runId, metadata: { model: result.response.model, provider: result.response.provider, toolCalls: finalToolCalls.length } as any } as any);
        await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_awaiting_approval', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, agentDefinitionId: (run as any).agentDefinitionId ?? null, agentVersionId: (run as any).agentVersionId, toolCalls: finalToolCalls } as any } as any);
        return { runId, status: 'awaiting_approval', toolCalls: finalToolCalls };
      }
      await m.getRepository(AgentRunStep).update({ id: (step as any).id } as any, { status: AgentRunStepStatus.SUCCEEDED, output: { text: String(finalContent), toolCalls: finalToolCalls }, finishedAt: new Date() } as any);
      await runRepo.update({ id: runId } as any, { status: AgentRunStatus.SUCCEEDED, output: { text: String(finalContent), toolCalls: finalToolCalls }, finishedAt: new Date(), error: null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'agent_run.succeeded', resourceType: 'agent_run', resourceId: runId, metadata: { model: result.response.model, provider: result.response.provider, toolCalls: finalToolCalls.length } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.run_succeeded', aggregateType: 'agent_run', aggregateId: runId, payload: { workspaceId, runId, agentDefinitionId: (run as any).agentDefinitionId ?? null, agentVersionId: (run as any).agentVersionId, model: result.response.model, provider: result.response.provider, toolCalls: finalToolCalls.length } as any } as any);
      return { runId, status: 'succeeded', toolCalls: finalToolCalls };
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


async function maybeExecuteDeclaredTool(m: any, args: { workspaceId: string; runId: string; stepId: string; run: any; version: any; allowedTools: Set<string>; maxSteps: number }) {
  if (args.maxSteps < 2) return [] as Array<Record<string, unknown>>;
  const toolKey = Array.from(args.allowedTools)[0];
  if (!toolKey) return [] as Array<Record<string, unknown>>;
  const tool = await m.getRepository(AgentToolDefinition).findOne({ where: { workspaceId: args.workspaceId, key: toolKey } as any });
  if (!tool || String((tool as any).status) !== 'active') return [{ toolKey, status: 'skipped', reason: 'TOOL_NOT_ACTIVE' }];
  const input: Record<string, unknown> = {};
  const schema = ((tool as any).inputSchema ?? {}) as any;
  if (schema && typeof schema === 'object' && Object.keys(schema).length > 0) {
    const v = validateJsonSchema(input, schema);
    if (!v.valid) {
      const call = await m.getRepository(AgentToolCall).save({ workspaceId: args.workspaceId, runId: args.runId, stepId: args.stepId, toolDefinitionId: (tool as any).id, toolKey, status: 'failed', idempotencyKey: `${args.runId}:${toolKey}:schema`, inputRedacted: { keys: [] }, errorCode: 'INVALID_INPUT', errorMessage: v.errors.join('; ').slice(0, 1000), requestedBy: (args.run as any).requestedBy ?? null, finishedAt: new Date(), metadata: { source: 'agent_runtime' } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId: args.workspaceId, actorId: (args.run as any).requestedBy ?? null, action: 'agent_tool.invalid_input', resourceType: 'agent_tool_call', resourceId: (call as any).id, metadata: { toolKey, runId: args.runId } as any } as any);
      return [{ toolKey, status: 'failed', error: 'INVALID_INPUT', toolCallId: (call as any).id }];
    }
  }
  const payload = { toolKey, input, runId: args.runId };
  const normalize = (v: any): any => Array.isArray(v) ? v.map(normalize) : (v && typeof v === 'object' ? Object.keys(v).sort().reduce((acc: any, k) => { acc[k] = normalize(v[k]); return acc; }, {}) : v);
  const payloadHash = createHash('sha256').update(JSON.stringify(normalize(payload))).digest('hex');
  const existingApproval = await m.getRepository(AgentApproval).findOne({ where: { workspaceId: args.workspaceId, runId: args.runId, actionType: 'tool.execute', resourceId: toolKey, payloadHash } as any, order: { createdAt: 'DESC' } as any });
  const approved = !!(existingApproval && String((existingApproval as any).status) === AgentApprovalStatus.APPROVED);
  const decision = canExecuteToolNow({ enabled: true, requiresApproval: Boolean((tool as any).requiresApproval), riskLevel: String((tool as any).riskLevel ?? 'medium'), approved });
  if (!decision.allowed) {
    if (existingApproval && String((existingApproval as any).status) === AgentApprovalStatus.PENDING) {
      return [{ toolKey, status: 'denied', error: decision.reason, approvalId: (existingApproval as any).id, pending: true }];
    }
    const call = await m.getRepository(AgentToolCall).save({ workspaceId: args.workspaceId, runId: args.runId, stepId: args.stepId, toolDefinitionId: (tool as any).id, toolKey, status: 'denied', idempotencyKey: `${args.runId}:${toolKey}:approval:${payloadHash.slice(0,12)}`, inputRedacted: { keys: [] }, errorCode: decision.reason ?? 'DENIED', errorMessage: decision.reason ?? 'denied', requestedBy: (args.run as any).requestedBy ?? null, finishedAt: new Date(), metadata: { source: 'agent_runtime' } } as any);
    let approvalId: string | null = null;
    if (decision.reason === 'APPROVAL_REQUIRED') {
      const riskLevel = String((tool as any).riskLevel ?? 'high');
      const expiresInMinutes = defaultApprovalExpiryMinutes({ actionType: 'tool.execute', riskLevel });
      const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);
      const approval = await m.getRepository(AgentApproval).save({ workspaceId: args.workspaceId, runId: args.runId, toolCallId: (call as any).id, actionType: 'tool.execute', resourceType: 'agent_tool', resourceId: toolKey, status: AgentApprovalStatus.PENDING, riskLevel, payload, payloadHash, reason: 'Tool execution requires approval', requestedBy: (args.run as any).requestedBy ?? null, expiresAt, metadata: { toolCallId: (call as any).id, source: 'agent_runtime', expiresInMinutes } } as any);
      approvalId = (approval as any).id;
      await m.getRepository(AgentApprovalEvent).save({ workspaceId: args.workspaceId, approvalId, eventType: 'requested', actorId: (args.run as any).requestedBy ?? null, payload: { toolKey, toolCallId: (call as any).id } } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId: args.workspaceId, eventType: 'agent.approval_requested', aggregateType: 'agent_approval', aggregateId: approvalId, payload: { approvalId, actionType: 'tool.execute', toolKey, toolCallId: (call as any).id, runId: args.runId } } as any);
    }
    await m.getRepository(AuditLog).insert({ workspaceId: args.workspaceId, actorId: (args.run as any).requestedBy ?? null, action: 'agent_tool.denied', resourceType: 'agent_tool_call', resourceId: (call as any).id, metadata: { toolKey, runId: args.runId, reason: decision.reason, approvalId } as any } as any);
    return [{ toolKey, status: 'denied', error: decision.reason, toolCallId: (call as any).id, approvalId }];
  }
  const output = toolKey === 'workspace.summary'
    ? { ok: true, tool: toolKey, summary: { assets: Number((await m.query(`SELECT COUNT(*)::int AS count FROM assets WHERE workspace_id = $1 AND deleted_at IS NULL`, [args.workspaceId]))[0]?.count ?? 0), opportunities: Number((await m.query(`SELECT COUNT(*)::int AS count FROM opportunities WHERE workspace_id = $1 AND deleted_at IS NULL`, [args.workspaceId]))[0]?.count ?? 0) } }
    : { ok: true, mode: 'noop', tool: toolKey };
  const approvalId = approved && existingApproval ? (existingApproval as any).id : null;
  const call = await m.getRepository(AgentToolCall).save({ workspaceId: args.workspaceId, runId: args.runId, stepId: args.stepId, toolDefinitionId: (tool as any).id, toolKey, status: 'succeeded', idempotencyKey: `${args.runId}:${toolKey}:ok:${payloadHash.slice(0,12)}`, inputRedacted: { keys: [] }, outputRedacted: output, requestedBy: (args.run as any).requestedBy ?? null, approvedBy: approved ? ((existingApproval as any)?.decidedBy ?? (args.run as any).requestedBy ?? null) : null, approvalId, startedAt: new Date(), finishedAt: new Date(), metadata: { source: 'agent_runtime', approvalId } } as any);
  if (approvalId) await m.getRepository(AgentApproval).update({ id: approvalId } as any, { toolCallId: (call as any).id } as any);
  await m.getRepository(AuditLog).insert({ workspaceId: args.workspaceId, actorId: (args.run as any).requestedBy ?? null, action: 'agent_tool.executed', resourceType: 'agent_tool_call', resourceId: (call as any).id, metadata: { toolKey, runId: args.runId, approvalId } as any } as any);
  return [{ toolKey, status: 'succeeded', toolCallId: (call as any).id, output, approvalId }];
}
