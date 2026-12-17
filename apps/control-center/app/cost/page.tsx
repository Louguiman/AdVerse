import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { array, compact, idOf, record, text } from '@/lib/view';

export default async function CostPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const [usage, policy, runs] = await Promise.all([
    safeApiFetch<Record<string, unknown>>('/agent-ops/usage'),
    safeApiFetch<unknown>('/agent-ops/policy'),
    safeApiFetch<unknown[]>('/agent-runs'),
  ]);
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Cost Center</h1>
      <Panel title="Daily usage" description="Micro-USD totals from agent run usage records">
        {usage.ok ? <JsonBlock value={usage.value} /> : <div className="empty">{usage.error}</div>}
      </Panel>
      <Panel title="Ops policy" description="Kill switches, budgets, and concurrency limits">
        {policy.ok ? <JsonBlock value={policy.value} /> : <div className="empty">{policy.error}</div>}
      </Panel>
      <Panel title="Per-run cost" description="Cost and token totals exposed by the run inspector">
        {runs.ok && runs.value.length > 0 ? runs.value.map((run, index) => (
          <div className="row" key={`${idOf(run)}-${index}`}>
            <div className="row-main">
              <div className="row-title code">{idOf(run)}</div>
              <div className="row-meta">{compact(record(run).status)} · {compact(record(run).costMicrosUsd)} · {text(record(run).inputTokens ?? '')} in / {text(record(run).outputTokens ?? '')} out</div>
            </div>
          </div>
        )) : <div className="empty">{runs.ok ? 'No run cost data.' : runs.error}</div>}
      </Panel>
      {runs.ok && array(runs.value).length > 0 ? <Panel title="Raw run records"><JsonBlock value={runs.value} /></Panel> : null}
    </>
  );
}
