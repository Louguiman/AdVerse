import Link from 'next/link';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch, withQuery } from '@/lib/api';
import { oneParam, type SearchParams } from '@/lib/page';
import { compact, idOf, record } from '@/lib/view';

export default async function RunsPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const agentDefinitionId = oneParam(searchParams.agentDefinitionId);
  const runs = await safeApiFetch<unknown[]>(withQuery('/agent-runs', { agentDefinitionId }));
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Run Inspector</h1>
      <Panel title="Filter" description="Filter workspace run history by agent definition">
        <div className="panel-body">
          <form className="action-form" action="/runs" method="GET">
            <input name="agentDefinitionId" placeholder="Agent definition id" defaultValue={agentDefinitionId} />
            <button type="submit">Apply</button>
          </form>
        </div>
      </Panel>
      <Panel title="Agent runs" description="Open a run for steps, messages, evidence, tool calls, and cost">
        {runs.ok && runs.value.length > 0 ? runs.value.map((run, index) => {
          const row = record(run);
          const id = idOf(run);
          return (
            <div className="row" key={`${id}-${index}`}>
              <div className="row-main">
                <div className="row-title"><Link href={`/runs/${encodeURIComponent(id)}`}>{id}</Link></div>
                <div className="row-meta">
                  {compact(row.status)} · {compact(row.agentDefinitionId)} · {compact(row.goal)} · {compact(row.finishedAt ?? row.createdAt)}
                </div>
              </div>
            </div>
          );
        }) : <div className="empty">{runs.ok ? 'No runs found.' : runs.error}</div>}
      </Panel>
    </>
  );
}
