export type WorkflowNodeStatus = 'pending' | 'completed' | 'skipped' | 'failed';

export interface WorkflowGraphDefinition {
  key: string;
  nodes: string[];
}

export interface WorkflowCheckpointRecord {
  nodeKey: string | null;
  sequence: number;
}

export interface WorkflowNodeContext<TState extends Record<string, unknown> = Record<string, unknown>> {
  workspaceId: string;
  runId: string;
  graphKey: string;
  node: string;
  state: TState;
}

export type WorkflowNodeHandler<TState extends Record<string, unknown> = Record<string, unknown>> = (
  ctx: WorkflowNodeContext<TState>,
) => Promise<TState | void> | TState | void;

export class WorkflowGraph<TState extends Record<string, unknown> = Record<string, unknown>> {
  constructor(
    public readonly definition: WorkflowGraphDefinition,
    private readonly handlers: Record<string, WorkflowNodeHandler<TState>> = {},
  ) {}

  nextNodes(completedNodeKeys: Set<string>): string[] {
    return this.definition.nodes.filter((n) => !completedNodeKeys.has(n));
  }

  async runNode(node: string, ctx: WorkflowNodeContext<TState>): Promise<TState> {
    const handler = this.handlers[node];
    if (!handler) return ctx.state;
    const out = await handler(ctx);
    return (out ?? ctx.state) as TState;
  }
}

export function createBuiltinGraph(graphKey: string): WorkflowGraph {
  const nodesByKey: Record<string, string[]> = {
    'opportunity-discovery': ['start', 'collect_signals', 'cluster_keywords', 'score_opportunities', 'human_review', 'complete'],
    'content-research': ['start', 'gather_sources', 'draft_brief', 'complete'],
    'content-quality': ['start', 'quality_checks', 'recommendations', 'complete'],
  };
  return new WorkflowGraph({ key: graphKey, nodes: nodesByKey[graphKey] ?? ['start', 'execute', 'complete'] });
}
