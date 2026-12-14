import {
  Annotation,
  END,
  START,
  StateGraph,
} from '@langchain/langgraph';
import type { WorkflowGraph } from '@adverse/agent-graph';
import { PostgresWorkflowCheckpointer } from './langgraph-checkpointer';

const WorkflowState = Annotation.Root({
  data: Annotation<Record<string, unknown>>({
    reducer: (_left: Record<string, unknown>, right: Record<string, unknown>) => right,
    default: () => ({}),
  }),
  node: Annotation<string>({
    reducer: (_left: string, right: string) => right,
    default: () => '',
  }),
  steps: Annotation<number>({
    reducer: (left: number, right: number) => left + right,
    default: () => 0,
  }),
});

export interface LangGraphWorkflowResult {
  status: 'succeeded' | 'cancelled';
  node: string;
  data: Record<string, unknown>;
}

export async function runLangGraphWorkflow(params: {
  workspaceId: string;
  workflowRunId: string;
  graph: WorkflowGraph;
  nodes: string[];
  maxNodes: number;
  deadlineAt: number | null;
  initialState: Record<string, unknown>;
  isCancelled: () => Promise<boolean>;
}): Promise<LangGraphWorkflowResult> {
  const { workspaceId, workflowRunId, graph, nodes, maxNodes, deadlineAt, initialState, isCancelled } = params;
  if (nodes.length === 0) return { status: 'succeeded', node: '', data: initialState };

  const checkpointer = new PostgresWorkflowCheckpointer(workspaceId);
  const latestCheckpointId = await checkpointer.latestCheckpointId(workflowRunId);
  let executed = 0;
  const builder = new StateGraph<typeof WorkflowState.spec, typeof WorkflowState.State, typeof WorkflowState.Update, string>(WorkflowState);

  for (const node of nodes) {
    builder.addNode(node, async (state: typeof WorkflowState.State) => {
      if (await isCancelled()) throw new Error('Workflow cancelled');
      if (deadlineAt && Date.now() > deadlineAt) throw new Error('Workflow deadline exceeded');
      if (executed >= maxNodes) throw new Error('Workflow max node limit exceeded');
      executed += 1;
      const next = await graph.runNode(node, {
        workspaceId,
        runId: workflowRunId,
        graphKey: graph.definition.key,
        node,
        state: state.data,
      });
      return { data: next, node, steps: 1 };
    });
  }

  builder.addEdge(START, nodes[0]);
  for (let i = 0; i < nodes.length - 1; i += 1) builder.addEdge(nodes[i], nodes[i + 1]);
  builder.addEdge(nodes[nodes.length - 1], END);

  const compiled = builder.compile({ checkpointer, name: graph.definition.key });
  const baseConfig = {
    configurable: {
      thread_id: workflowRunId,
      workspaceId,
      ...(latestCheckpointId ? { checkpoint_id: latestCheckpointId } : {}),
    },
    recursionLimit: Math.max(maxNodes + 2, 10),
  };
  const current = latestCheckpointId
    ? await checkpointer.getTuple(baseConfig)
    : undefined;
  const input = current
    ? current.checkpoint.channel_values
    : { data: initialState, node: '', steps: 0 };
  const result = await compiled.invoke(input as typeof WorkflowState.State, baseConfig);
  if (await isCancelled()) return { status: 'cancelled', node: result.node, data: result.data };
  return { status: 'succeeded', node: result.node, data: result.data };
}
