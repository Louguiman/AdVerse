import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { JsonBlock } from '@/components/json-block';
import { requireSession, safeApiFetch } from '@/lib/api';
import { oneParam, type SearchParams } from '@/lib/page';
import { compact, idOf, record, titleOf } from '@/lib/view';

export default async function EvaluationsPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const agentId = oneParam(searchParams.agentId);
  const versionId = oneParam(searchParams.versionId);
  const agents = await safeApiFetch<unknown[]>('/agents');
  const versions = agentId ? await safeApiFetch<unknown[]>(`/agents/${encodeURIComponent(agentId)}/versions`) : null;
  const evaluations = agentId && versionId
    ? await safeApiFetch<unknown[]>(`/agents/${encodeURIComponent(agentId)}/versions/${encodeURIComponent(versionId)}/evaluations`)
    : null;
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Evaluation Lab</h1>
      <Panel title="Select version" description="Evaluations are scoped to an agent version">
        <div className="panel-body">
          <form className="action-form" action="/evaluations" method="GET">
            <select name="agentId" defaultValue={agentId}>
              <option value="">Agent</option>
              {agents.ok ? agents.value.map((agent, index) => (
                <option key={`${idOf(agent)}-${index}`} value={idOf(agent)}>{titleOf(agent)}</option>
              )) : null}
            </select>
            <select name="versionId" defaultValue={versionId}>
              <option value="">Version</option>
              {versions?.ok ? versions.value.map((version, index) => (
                <option key={`${idOf(version)}-${index}`} value={idOf(version)}>{titleOf(version)}</option>
              )) : null}
            </select>
            <button type="submit">Load</button>
          </form>
        </div>
      </Panel>
      <Panel title="Evaluation records" description="Activation requires a passing minimum-score evaluation">
        {evaluations ? (evaluations.ok && evaluations.value.length > 0 ? evaluations.value.map((evaluation, index) => {
          const row = record(evaluation);
          return (
            <div className="row" key={`${idOf(evaluation)}-${index}`}>
              <div className="row-main">
                <div className="row-title code">{idOf(evaluation)}</div>
                <div className="row-meta">{compact(row.status)} · {compact(row.score)} · {compact(row.createdAt)}</div>
              </div>
            </div>
          );
        }) : evaluations.ok ? <div className="empty">No evaluations for this version.</div> : <div className="empty">{evaluations.error}</div>) : <div className="empty">Select an agent version.</div>}
      </Panel>
      {evaluations?.ok ? <Panel title="Raw evaluations"><JsonBlock value={evaluations.value} /></Panel> : null}
      {agents.ok ? <Panel title="Agents"><JsonBlock value={agents.value} /></Panel> : <div className="notice error">{agents.error}</div>}
      {versions?.ok ? <Panel title="Versions"><JsonBlock value={versions.value} /></Panel> : null}
      {versions && !versions.ok ? <div className="notice error">{versions.error}</div> : null}
    </>
  );
}
