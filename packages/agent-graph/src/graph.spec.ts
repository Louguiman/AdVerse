import assert from 'node:assert/strict';
import { createBuiltinGraph } from './index';

function main() {
  const g = createBuiltinGraph('opportunity-discovery');
  assert.deepEqual(g.definition.nodes, ['start', 'collect_signals', 'cluster_keywords', 'score_opportunities', 'human_review', 'complete']);
  assert.deepEqual(g.nextNodes(new Set(['start', 'collect_signals'])), ['cluster_keywords', 'score_opportunities', 'human_review', 'complete']);
  const fallback = createBuiltinGraph('unknown');
  assert.deepEqual(fallback.definition.nodes, ['start', 'execute', 'complete']);
  console.log('agent-graph spec: OK');
}

main();
