import Link from 'next/link';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { compact, idOf, record, text, titleOf } from '@/lib/view';

export default async function AgentsPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [agents, tools] = await Promise.all([
    safeApiFetch<unknown[]>('/agents'),
    safeApiFetch<unknown[]>('/agents/tools'),
  ]);
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Agent Directory</h1>
      <Panel title="Definitions" description="Registered agents and their current status">
        {agents.ok && agents.value.length > 0 ? agents.value.map((agent, index) => {
          const row = record(agent);
          const id = idOf(agent);
          return (
            <div className="row" key={`${id}-${index}`}>
              <div className="row-main">
                <div className="row-title"><Link href={`/agents/${encodeURIComponent(id)}`}>{titleOf(agent)}</Link></div>
                <div className="row-meta">{compact(row.status)} · {compact(row.description)} · {id}</div>
              </div>
            </div>
          );
        }) : <div className="empty">{agents.ok ? 'No agent definitions.' : agents.error}</div>}
      </Panel>
      <Panel title="Tool registry" description="Tools available to governed agent runs">
        {tools.ok && tools.value.length > 0 ? tools.value.map((tool, index) => {
          const row = record(tool);
          return (
            <div className="row" key={`${idOf(tool)}-${index}`}>
              <div className="row-main">
                <div className="row-title">{titleOf(tool)}</div>
                <div className="row-meta">{compact(row.actionType ?? row.riskLevel ?? row.description)}</div>
              </div>
            </div>
          );
        }) : <div className="empty">{tools.ok ? 'No tools registered.' : tools.error}</div>}
      </Panel>
      <Panel title="Raw definitions" description="Unfiltered API response for auditing">
        <pre className="json">{text(agents.ok ? agents.value : agents.error)}</pre>
      </Panel>
    </>
  );
}
