import Link from 'next/link';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { JsonBlock } from '@/components/json-block';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { array, compact, idOf, record, text, titleOf } from '@/lib/view';

type Props = { params: { agentId: string }; searchParams: SearchParams };

export default async function AgentDetailPage({ params, searchParams }: Props) {
  requireSession();
  const agentId = encodeURIComponent(params.agentId);
  const [detail, versions] = await Promise.all([
    safeApiFetch<unknown>(`/agents/${agentId}`),
    safeApiFetch<unknown[]>(`/agents/${agentId}/versions`),
  ]);
  const agentRuns = await safeApiFetch<unknown[]>(`/agents/${agentId}/runs`);
  const versionRows = versions.ok ? versions.value : [];
  const prompts = versionRows.length > 0 && idOf(versionRows[0]) !== '—'
    ? await safeApiFetch<unknown[]>(`/agents/${agentId}/versions/${encodeURIComponent(idOf(versionRows[0]))}/prompts`)
    : null;

  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>{titleOf(detail.ok ? detail.value : null)}</h1>
      <Panel title="Definition" description="Agent document returned by the registry">
        {detail.ok ? <JsonBlock value={detail.value} /> : <div className="empty">{detail.error}</div>}
      </Panel>
      <Panel title="Versions" description="Prompt/model versions and activation state">
        {versions.ok && versionRows.length > 0 ? versionRows.map((version, index) => (
          <div className="row" key={`${idOf(version)}-${index}`}>
            <div className="row-main">
              <div className="row-title">{titleOf(version)}</div>
              <div className="row-meta">{compact(record(version).status)} · {idOf(version)}</div>
            </div>
          </div>
        )) : <div className="empty">{versions.ok ? 'No versions.' : versions.error}</div>}
      </Panel>
      <Panel title="Prompts" description={`Prompts for ${idOf(versionRows[0] ?? null)}`}>
        {prompts ? (prompts.ok ? <JsonBlock value={prompts.value} /> : <div className="empty">{prompts.error}</div>) : <div className="empty">No version selected.</div>}
      </Panel>
      <Panel title="Runs" description="Recent runs for this agent">
        {agentRuns.ok && agentRuns.value.length > 0 ? agentRuns.value.map((run, index) => (
          <div className="row" key={`${idOf(run)}-${index}`}>
            <div className="row-main">
              <div className="row-title"><Link href={`/runs/${encodeURIComponent(idOf(run))}`}>{idOf(run)}</Link></div>
              <div className="row-meta">{compact(record(run).status)} · {compact(record(run).finishedAt ?? record(run).createdAt)}</div>
            </div>
          </div>
        )) : <div className="empty">{agentRuns.ok ? 'No runs for this agent.' : agentRuns.error}</div>}
      </Panel>
      <Panel title="Raw response" description={`Registry payload for ${params.agentId}`}>
        <pre className="json">{text(array(detail.ok ? [detail.value] : []))}</pre>
      </Panel>
    </>
  );
}
