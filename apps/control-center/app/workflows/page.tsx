import Link from 'next/link';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { array, compact, idOf, record, text, titleOf } from '@/lib/view';

export default async function WorkflowsPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [graphs, definitions, runs] = await Promise.all([
    safeApiFetch<unknown[]>('/workflow-graphs'),
    safeApiFetch<unknown[]>('/workflow-definitions'),
    safeApiFetch<unknown[]>('/workflow-runs'),
  ]);
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Workflows</h1>
      <Panel title="Templates" description="Available graph templates">
        {graphs.ok && graphs.value.length > 0 ? graphs.value.map((graph, index) => {
          const row = record(graph);
          return (
            <div className="row" key={`${text(row.key)}-${index}`}>
              <div className="row-main">
                <div className="row-title">{text(row.key)}</div>
                <div className="row-meta">{array(row.nodes).map(text).join(' → ')}</div>
              </div>
            </div>
          );
        }) : <div className="empty">{graphs.ok ? 'No templates.' : graphs.error}</div>}
      </Panel>
      <Panel title="Definitions" description="Workspace workflow definitions">
        {definitions.ok && definitions.value.length > 0 ? definitions.value.map((definition, index) => {
          const row = record(definition);
          return (
            <div className="row" key={`${idOf(definition)}-${index}`}>
              <div className="row-main">
                <div className="row-title">{titleOf(definition)}</div>
                <div className="row-meta">{compact(row.graphKey)} · {compact(row.status)} · {idOf(definition)}</div>
              </div>
            </div>
          );
        }) : <div className="empty">{definitions.ok ? 'No definitions.' : definitions.error}</div>}
      </Panel>
      <Panel title="Workflow runs" description="Open a run to inspect checkpoints and wait state">
        {runs.ok && runs.value.length > 0 ? runs.value.map((run, index) => {
          const row = record(run);
          const id = idOf(run);
          return (
            <div className="row" key={`${id}-${index}`}>
              <div className="row-main">
                <div className="row-title"><Link href={`/workflow-runs/${encodeURIComponent(id)}`}>{id}</Link></div>
                <div className="row-meta">{compact(row.status)} · {compact(row.currentNode)} · {compact(row.finishedAt ?? row.createdAt)}</div>
              </div>
            </div>
          );
        }) : <div className="empty">{runs.ok ? 'No workflow runs.' : runs.error}</div>}
      </Panel>
    </>
  );
}
