import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { CheckpointTuple } from '@langchain/langgraph';
import { createBuiltinGraph } from '@adverse/agent-graph';
import { AppDataSource, withWorkspaceContext } from '@adverse/database';
import { PostgresWorkflowCheckpointer } from './langgraph-checkpointer';
import { runLangGraphWorkflow } from './langgraph-runtime';
import { handleWorkflowRunRequested } from './workflows';

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = randomUUID();
  const definitionId = randomUUID();
  const runId = randomUUID();
  const runId2 = randomUUID();
  const graph = createBuiltinGraph('content-research');
  const discoveryDefId = randomUUID();
  const discoveryRunId = randomUUID();
  const discoveryGraph = createBuiltinGraph('opportunity-discovery');
  const agentDefId = randomUUID();
  const agentVersionId = randomUUID();

  await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
    await m.query(
      `INSERT INTO workspaces (id,name,slug,type) VALUES ($1,$2,$3,'internal')`,
      [workspaceId, 'LangGraph Spec', `lg-spec-${workspaceId.slice(0, 8)}`],
    );
    await m.query(
      `INSERT INTO workflow_definitions (id,workspace_id,key,name,graph_key) VALUES ($1,$2,$3,$4,$5)`,
      [definitionId, workspaceId, `lg-spec-${definitionId.slice(0, 8)}`, 'LangGraph Spec', graph.definition.key],
    );
    await m.query(
      `INSERT INTO workflow_definitions (id,workspace_id,key,name,graph_key) VALUES ($1,$2,$3,$4,$5)`,
      [discoveryDefId, workspaceId, `lg-discovery-${discoveryDefId.slice(0, 8)}`, 'Discovery Spec', discoveryGraph.definition.key],
    );
    await m.query(
      `INSERT INTO agent_definitions (id,workspace_id,key,name,category,status,current_version_id,created_at,updated_at)
       VALUES ($1,$2,'trend-scout','Trend Scout','discovery','active',NULL,now(),now())`,
      [agentDefId, workspaceId],
    );
    await m.query(
      `INSERT INTO agent_versions (id,workspace_id,agent_definition_id,version,status,definition,created_at,updated_at)
       VALUES ($1,$2,$3,1,'active',$4::jsonb,now(),now())`,
      [agentVersionId, workspaceId, agentDefId, JSON.stringify({ key: 'trend-scout' })],
    );
    await m.query(`UPDATE agent_definitions SET current_version_id=$2 WHERE workspace_id=$3 AND id=$1`, [agentDefId, agentVersionId, workspaceId]);

    await m.query(
      `INSERT INTO workflow_runs (id,workspace_id,definition_id,status) VALUES ($1,$2,$3,'queued')`,
      [runId, workspaceId, definitionId],
    );
    await m.query(
      `INSERT INTO workflow_runs (id,workspace_id,definition_id,status) VALUES ($1,$2,$3,'queued')`,
      [runId2, workspaceId, definitionId],
    );
    await m.query(
      `INSERT INTO workflow_runs (id,workspace_id,definition_id,status,input) VALUES ($1,$2,$3,'queued',$4::jsonb)`,
      [discoveryRunId, workspaceId, discoveryDefId, JSON.stringify({ market: 'ai tools' })],
    );
  });

  try {
    const result = await runLangGraphWorkflow({
      workspaceId,
      workflowRunId: runId,
      graph,
      nodes: graph.definition.nodes,
      maxNodes: 25,
      deadlineAt: null,
      initialState: { refs: { definitionId, runId }, marker: 'v1' },
      isCancelled: async () => false,
    });
    assert.equal(result.status, 'succeeded');
    assert.equal(result.node, 'complete');
    assert.equal(result.data.marker, 'v1');

    const checkpointer = new PostgresWorkflowCheckpointer(workspaceId);
    const tuples: CheckpointTuple[] = [];
    for await (const tuple of checkpointer.list({ configurable: { thread_id: runId } })) tuples.push(tuple);
    assert.ok(tuples.length >= graph.definition.nodes.length);
    const savedData = tuples[0].checkpoint.channel_values.data as Record<string, unknown>;
    const savedSteps = Number(tuples[0].checkpoint.channel_values.steps ?? 0);
    assert.equal(savedData.marker, 'v1');
    assert.ok(savedSteps >= graph.definition.nodes.length);

    const handled = await handleWorkflowRunRequested({ workspaceId, workflowRunId: runId2 });
    assert.equal(handled.status, 'succeeded');
    assert.equal(handled.runtime, 'langgraph');
    const handledRows = await AppDataSource.query(
      `SELECT status, output FROM workflow_runs WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, runId2],
    );
    assert.equal(handledRows[0].status, 'succeeded');
    assert.equal(handledRows[0].output.langGraph, true);
    assert.equal(handledRows[0].output.refs.opportunityId, undefined);

    const waitingAgent = await handleWorkflowRunRequested({ workspaceId, workflowRunId: discoveryRunId });
    assert.equal(waitingAgent.status, 'waiting');
    const createdAgentRunId = (waitingAgent as any).agentRunId as string;
    assert.ok(createdAgentRunId);
    const waitingAgentRows = await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => m.query(
      `SELECT status, output, current_node FROM workflow_runs WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, discoveryRunId],
    ));
    assert.equal(waitingAgentRows[0].status, 'waiting');
    assert.equal(waitingAgentRows[0].current_node, 'collect_signals');
    assert.equal(waitingAgentRows[0].output.waitingFor, 'agent_run');
    assert.equal(waitingAgentRows[0].output.agentRunId, createdAgentRunId);

    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.query(`UPDATE agent_runs SET status='succeeded', finished_at=now(), updated_at=now() WHERE workspace_id=$1 AND id=$2`, [workspaceId, createdAgentRunId]);
      await m.query(`UPDATE workflow_runs SET status='queued', updated_at=now() WHERE workspace_id=$1 AND id=$2`, [workspaceId, discoveryRunId]);
    });

    const waiting = await handleWorkflowRunRequested({ workspaceId, workflowRunId: discoveryRunId });
    assert.equal(waiting.status, 'waiting');
    const waitingRows = await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => m.query(
      `SELECT status, output, current_node FROM workflow_runs WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, discoveryRunId],
    ));
    assert.equal(waitingRows[0].status, 'waiting');
    assert.equal(waitingRows[0].current_node, 'human_review');
    assert.equal(waitingRows[0].output.waitingFor, 'approval');
    assert.ok(waitingRows[0].output.approvalId);

    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.query(
        `UPDATE agent_approvals SET status='approved', decided_by=$3, decision_reason='ok', decided_at=now() WHERE workspace_id=$1 AND id=$2`,
        [workspaceId, waitingRows[0].output.approvalId, null],
      );
      await m.query(
        `UPDATE workflow_runs SET status='queued', updated_at=now() WHERE workspace_id=$1 AND id=$2`,
        [workspaceId, discoveryRunId],
      );
    });

    const resumed = await handleWorkflowRunRequested({ workspaceId, workflowRunId: discoveryRunId });
    assert.equal(resumed.status, 'succeeded');
    const resumedRows = await AppDataSource.query(
      `SELECT status, output FROM workflow_runs WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, discoveryRunId],
    );
    assert.equal(resumedRows[0].status, 'succeeded');
    assert.equal(resumedRows[0].output.langGraph, true);
    assert.ok(resumedRows[0].output.refs.opportunityId);
    const outcomeRows = await AppDataSource.query(
      `SELECT id, status, market FROM opportunities WHERE workspace_id = $1 AND slug = $2`,
      [workspaceId, `workflow-${discoveryRunId}`],
    );
    assert.equal(outcomeRows.length, 1);
    assert.equal(outcomeRows[0].id, resumedRows[0].output.refs.opportunityId);
    assert.equal(outcomeRows[0].status, 'evaluated');
    assert.equal(outcomeRows[0].market, 'ai tools');

    console.log('langgraph runtime spec: OK');
  } finally {
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.query(`DELETE FROM workspaces WHERE id = $1`, [workspaceId]);
    });
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
