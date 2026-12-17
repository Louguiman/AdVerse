import { createHash } from 'node:crypto';
import { AppDataSource, AuditLog, OutboxEvent, WorkflowCheckpoint, WorkflowDefinition, WorkflowRun, AgentDefinition, AgentRun, AgentRunStatus, AgentApproval, AgentApprovalEvent, AgentApprovalStatus, withWorkspaceContext } from '@adverse/database';
import { createBuiltinGraph } from '@adverse/agent-graph';
import { defaultApprovalExpiryMinutes } from '@adverse/agent-policy';
import { runLangGraphWorkflow } from './langgraph-runtime';
import { materializeWorkflowOutcome } from './workflow-outcome';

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
      const config = ((def as any).config ?? {}) as Record<string, unknown>;
      const graph = createBuiltinGraph(graphKey);
      const configNodes = Array.isArray((config as any).nodes) ? (config as any).nodes.map((n: any) => typeof n === 'string' ? n : String(n?.key ?? '')).filter(Boolean) : null;
      const maxNodes = Math.max(1, Number(config.maxNodes ?? 25));
      const deadlineAtRaw = (config.deadlineAt ?? (run as any)?.metadata?.deadlineAt) as string | undefined;
      const deadlineAt = deadlineAtRaw ? new Date(String(deadlineAtRaw)).getTime() : null;
      if (deadlineAt && Date.now() > deadlineAt) throw new Error('Workflow deadline exceeded');
      const existing = await m.query(`SELECT node_key, state, metadata FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2 ORDER BY sequence ASC`, [workspaceId, workflowRunId]);
      const graphNodes = (configNodes && configNodes.length > 0 ? configNodes : graph.definition.nodes) as string[];
      const agentNodes: Record<string, { agentKey: string; stateIdKey: string; stateStatusKey: string; goal: string }> = {
        collect_signals: { agentKey: 'trend-scout', stateIdKey: 'collectSignalsAgentRunId', stateStatusKey: 'collectSignalsAgentRunStatus', goal: 'collect_signals' },
        cluster_keywords: { agentKey: 'keyword-analyst', stateIdKey: 'keywordAnalysisAgentRunId', stateStatusKey: 'keywordAnalysisAgentRunStatus', goal: 'cluster_keywords' },
        score_opportunities: { agentKey: 'market-analyst', stateIdKey: 'marketAnalysisAgentRunId', stateStatusKey: 'marketAnalysisAgentRunStatus', goal: 'score_opportunities' },
      };
      const waitingNodes = new Set(['collect_signals', 'cluster_keywords', 'score_opportunities', 'human_review']);
      const buildState = (rows: Array<{ state?: any; node_key?: string | null; metadata?: any }>) => {
        let s: Record<string, unknown> = { refs: { definitionId: (def as any).id, runId: workflowRunId } };
        for (const row of rows) {
          if (row?.metadata?.saver === 'langgraph') continue;
          if (typeof row?.node_key === 'string' && row.node_key.startsWith('langgraph:')) continue;
          if (row?.state && typeof row.state === 'object') s = { ...s, ...(row.state as Record<string, unknown>) };
        }
        return s;
      };
      if (!graphNodes.some((node) => waitingNodes.has(node))) {
        const result = await runLangGraphWorkflow({
          workspaceId,
          workflowRunId,
          graph,
          nodes: graphNodes,
          maxNodes,
          deadlineAt,
          initialState: buildState(existing as Array<{ state?: any }>),
          isCancelled: async () => {
            const fresh = await runRepo.findOne({ where: { id: workflowRunId } as any });
            return !!fresh && String((fresh as any).status) === 'cancelled';
          },
        });
        if (result.status === 'cancelled') {
          await runRepo.update({ id: workflowRunId } as any, { status: 'cancelled', finishedAt: new Date() } as any);
          return { workflowRunId, status: 'cancelled', skipped: true };
        }
        const lastNode = result.node || graphNodes[graphNodes.length - 1];
        const outcomeRefs = await materializeWorkflowOutcome({
          manager: m,
          workspaceId,
          workflowRunId,
          definitionId: String((def as any).id),
          graphKey,
          input: ((run as any).input ?? {}) as Record<string, unknown>,
          requestedBy: (run as any).requestedBy ?? null,
          agentRunId: null,
          config,
        });
        const output = { ok: true, graphKey, node: lastNode, refs: { definitionId: (def as any).id, ...(outcomeRefs ?? {}) }, langGraph: true };
        await runRepo.update({ id: workflowRunId } as any, { status: 'succeeded', currentNode: lastNode, output, finishedAt: new Date(), error: null } as any);
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.succeeded', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { graphKey, runtime: 'langgraph', outcomeRefs } as any } as any);
        await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_succeeded', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, graphKey, runtime: 'langgraph', outcomeRefs } } as any);
        return { workflowRunId, status: 'succeeded', graphKey, runtime: 'langgraph', outcomeRefs };
      }
      const done = new Set<string>();
      for (const r of existing as Array<{ node_key: string | null; metadata?: any; state?: any }>) {
        if (!r?.node_key) continue;
        if (r?.node_key.startsWith('langgraph:')) continue;
        if (r?.metadata?.waitingFor) {
          if (r.node_key === 'human_review') {
            const approvalId = r?.state?.humanReviewApprovalId;
            if (approvalId) {
              const approval = await m.getRepository(AgentApproval).findOne({ where: { id: String(approvalId), workspaceId } as any });
              const ast = String((approval as any)?.status ?? '');
              if (ast === AgentApprovalStatus.APPROVED) { done.add(r.node_key); continue; }
            }
          }
          const agentNode = agentNodes[r.node_key];
          if (agentNode) {
            const agentRunId = (r?.state as any)?.[agentNode.stateIdKey] ?? (r.node_key === 'collect_signals' ? (r?.state as any)?.agentRunId : undefined);
            if (agentRunId) {
              const ar = await m.getRepository(AgentRun).findOne({ where: { id: String(agentRunId) } as any });
              const st = String((ar as any)?.status ?? '');
              if (st === 'succeeded') { done.add(r.node_key); continue; }
            }
          }
          done.delete(r.node_key);
          continue;
        }
        if (r?.metadata?.completed === true || r.node_key !== 'start') done.add(r.node_key);
      }
      let seq = nextSeq;
      let lastNode = (run as any).currentNode ?? 'start';
      let state = buildState(existing as Array<{ state?: any }>);
      let segmentIndex = 0;
      const isCancelled = async () => {
        const fresh = await runRepo.findOne({ where: { id: workflowRunId } as any });
        return !!fresh && String((fresh as any).status) === 'cancelled';
      };
      for (let i = 0; i < graphNodes.length; i += 1) {
        const node = graphNodes[i];
        if (!waitingNodes.has(node)) {
          const segment: string[] = [];
          while (i < graphNodes.length && !waitingNodes.has(graphNodes[i])) { segment.push(graphNodes[i]); i += 1; }
          i -= 1;
          const remaining = segment.filter((n) => !done.has(n));
          if (remaining.length > 0) {
            const result = await runLangGraphWorkflow({
              workspaceId,
              workflowRunId: `${workflowRunId}:s${segmentIndex}`,
              graph,
              nodes: segment,
              maxNodes,
              deadlineAt,
              initialState: state,
              isCancelled,
            });
            if (result.status === 'cancelled') {
              await runRepo.update({ id: workflowRunId } as any, { status: 'cancelled', finishedAt: new Date() } as any);
              return { workflowRunId, status: 'cancelled', skipped: true };
            }
            state = result.data;
            lastNode = result.node || segment[segment.length - 1];
            for (const n of segment) {
              if (!done.has(n)) {
                await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: seq++, nodeKey: n, state: { ...state, node: n }, metadata: { graphKey, completed: true, langGraphSegment: segmentIndex } } as any);
                done.add(n);
              }
            }
          } else {
            lastNode = segment[segment.length - 1] ?? lastNode;
          }
          segmentIndex += 1;
          continue;
        }
        if (done.has(node)) { lastNode = node; continue; }
        if (seq - nextSeq >= maxNodes) throw new Error('Workflow max node limit exceeded');
        if (deadlineAt && Date.now() > deadlineAt) throw new Error('Workflow deadline exceeded');
        const fresh = await runRepo.findOne({ where: { id: workflowRunId } as any });
        if (fresh && String((fresh as any).status) === 'cancelled') return { workflowRunId, status: 'cancelled', skipped: true };
        await runRepo.update({ id: workflowRunId } as any, { currentNode: node } as any);

        const agentNode = agentNodes[node];
        if (agentNode) {
          const existingRunId = (state as any)[agentNode.stateIdKey] as string | undefined;
          if (existingRunId) {
            const ar = await m.getRepository(AgentRun).findOne({ where: { id: existingRunId } as any });
            const st = String((ar as any)?.status ?? '');
            if (st === 'succeeded') {
              state = { ...state, [agentNode.stateStatusKey]: st };
            } else if (st === 'failed' || st === 'cancelled') {
              throw new Error(`Agent run ${existingRunId} ended with ${st}`);
            } else {
              await runRepo.update({ id: workflowRunId } as any, { status: 'waiting', currentNode: node, output: { waitingFor: 'agent_run', agentRunId: existingRunId, agentRunStatus: st, node } } as any);
              return { workflowRunId, status: 'waiting', agentRunId: existingRunId };
            }
          } else {
            const agent = await m.getRepository(AgentDefinition).findOne({ where: { workspaceId, key: agentNode.agentKey } as any });
            if ((agent as any)?.currentVersionId) {
              const agentRun = await m.getRepository(AgentRun).save({
                workspaceId,
                agentDefinitionId: (agent as any).id,
                agentVersionId: (agent as any).currentVersionId,
                status: AgentRunStatus.QUEUED,
                trigger: 'workflow',
                goal: agentNode.goal,
                input: { workflowRunId, graphKey, node, workflowInput: (run as any)?.input ?? {}, previousState: { collectSignalsAgentRunId: (state as any).collectSignalsAgentRunId ?? null, keywordAnalysisAgentRunId: (state as any).keywordAnalysisAgentRunId ?? null } },
                requestedBy: (run as any)?.requestedBy ?? null,
                metadata: { workflowRunId, node },
              } as any);
              await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'agent.run_requested', aggregateType: 'agent_run', aggregateId: (agentRun as any).id, payload: { workspaceId, runId: (agentRun as any).id, agentDefinitionId: (agent as any).id, agentVersionId: (agent as any).currentVersionId, requestedBy: (run as any)?.requestedBy ?? null, workflowRunId } } as any);
              state = { ...state, [agentNode.stateIdKey]: (agentRun as any).id, [`${node}AgentDefinitionId`]: (agent as any).id };
              await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: seq++, nodeKey: node, state: { ...state, node }, metadata: { graphKey, waitingFor: 'agent_run', agentRunId: (agentRun as any).id, agentKey: agentNode.agentKey } } as any);
              await runRepo.update({ id: workflowRunId } as any, { status: 'waiting', currentNode: node, output: { waitingFor: 'agent_run', agentRunId: (agentRun as any).id, agentKey: agentNode.agentKey } } as any);
              return { workflowRunId, status: 'waiting', agentRunId: (agentRun as any).id };
            }
          }
        }

        if (node === 'human_review') {
          const existingApprovalId = (state as any).humanReviewApprovalId as string | undefined;
          if (existingApprovalId) {
            const approval = await m.getRepository(AgentApproval).findOne({ where: { id: existingApprovalId, workspaceId } as any });
            const ast = String((approval as any)?.status ?? '');
            if (ast === AgentApprovalStatus.APPROVED) {
              state = { ...state, humanReviewStatus: ast };
            } else if (ast === AgentApprovalStatus.REJECTED || ast === AgentApprovalStatus.CANCELLED || ast === AgentApprovalStatus.EXPIRED) {
              throw new Error(`Human review ${existingApprovalId} ended with ${ast}`);
            } else {
              await runRepo.update({ id: workflowRunId } as any, { status: 'waiting', currentNode: node, output: { waitingFor: 'approval', approvalId: existingApprovalId, approvalStatus: ast } } as any);
              return { workflowRunId, status: 'waiting', approvalId: existingApprovalId };
            }
          } else {
            const payload = { workflowRunId, node, graphKey };
            const normalize = (v: unknown): unknown => {
              if (Array.isArray(v)) return v.map(normalize);
              if (v && typeof v === 'object') {
                const source = v as Record<string, unknown>;
                return Object.keys(source).sort().reduce<Record<string, unknown>>((acc, k) => {
                  acc[k] = normalize(source[k]);
                  return acc;
                }, {});
              }
              return v;
            };
            const payloadHash = createHash('sha256').update(JSON.stringify(normalize(payload))).digest('hex');
            const riskLevel = 'medium';
            const expiresInMinutes = defaultApprovalExpiryMinutes({ actionType: 'workflow.human_review', riskLevel });
            const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);
            const approval = await m.getRepository(AgentApproval).save({ workspaceId, runId: null, toolCallId: null, actionType: 'workflow.human_review', resourceType: 'workflow_run', resourceId: workflowRunId, status: AgentApprovalStatus.PENDING, riskLevel, payload, payloadHash, reason: 'Human review required before workflow completion', requestedBy: (run as any)?.requestedBy ?? null, expiresAt, metadata: { graphKey, node, expiresInMinutes } } as any);
            await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId: (approval as any).id, eventType: 'requested', actorId: (run as any)?.requestedBy ?? null, payload: { workflowRunId, node } } as any);
            await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.approval_requested', aggregateType: 'agent_approval', aggregateId: (approval as any).id, payload: { approvalId: (approval as any).id, actionType: 'workflow.human_review', workflowRunId } } as any);
            state = { ...state, humanReviewApprovalId: (approval as any).id };
            await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: workflowRunId, sequence: seq++, nodeKey: node, state: { ...state, node }, metadata: { graphKey, waitingFor: 'approval', approvalId: (approval as any).id } } as any);
            await runRepo.update({ id: workflowRunId } as any, { status: 'waiting', currentNode: node, output: { waitingFor: 'approval', approvalId: (approval as any).id } } as any);
            return { workflowRunId, status: 'waiting', approvalId: (approval as any).id };
          }
        }
        done.add(node);
        lastNode = node;
      }
      const outcomeRefs = await materializeWorkflowOutcome({
        manager: m,
        workspaceId,
        workflowRunId,
        definitionId: String((def as any).id),
        graphKey,
        input: ((run as any).input ?? {}) as Record<string, unknown>,
        requestedBy: (run as any).requestedBy ?? null,
        agentRunId: ((state as any).marketAnalysisAgentRunId as string | undefined)
          ?? ((state as any).keywordAnalysisAgentRunId as string | undefined)
          ?? ((state as any).collectSignalsAgentRunId as string | undefined)
          ?? ((state as any).agentRunId as string | undefined)
          ?? null,
        config,
      });
      const output = { ok: true, graphKey, node: lastNode, refs: { definitionId: (def as any).id, ...(outcomeRefs ?? {}) }, langGraph: true };
      await runRepo.update({ id: workflowRunId } as any, { status: 'succeeded', currentNode: lastNode, output, finishedAt: new Date(), error: null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.succeeded', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { graphKey, outcomeRefs } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_succeeded', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, graphKey, outcomeRefs } } as any);
      return { workflowRunId, status: 'succeeded', graphKey, outcomeRefs };
    } catch (e: any) {
      const err = e?.message ?? String(e);
      await runRepo.update({ id: workflowRunId } as any, { status: 'failed', error: err, finishedAt: new Date() } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: (run as any).requestedBy ?? null, action: 'workflow_run.failed', resourceType: 'workflow_run', resourceId: workflowRunId, metadata: { error: err.slice(0, 500) } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_failed', aggregateType: 'workflow_run', aggregateId: workflowRunId, payload: { workspaceId, workflowRunId, definitionId: (run as any).definitionId, error: err.slice(0, 1000) } as any } as any);
      throw e;
    }
  });
}
