import { ActionForm } from '@/components/action-form';
import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch, withQuery } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { idOf, record } from '@/lib/view';

type Props = { params: { runId: string }; searchParams: SearchParams };

export default async function RunDetailPage({ params, searchParams }: Props) {
  requireSession();
  const runId = encodeURIComponent(params.runId);
  const back = `/runs/${runId}`;
  const [detail, toolCalls] = await Promise.all([
    safeApiFetch<unknown>(`/agent-runs/${runId}`),
    safeApiFetch<unknown[]>(withQuery('/agents/tool-calls', { runId: params.runId })),
  ]);
  const run = detail.ok ? record(detail.value) : {};
  const status = String(run.status ?? '');
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Run {params.runId}</h1>
      <Panel title="Status and actions" description="Cancel and retry are audited API actions">
        <div className="row">
          <div className="row-main">
            <div className="row-title">{status || 'unknown'}</div>
            <div className="row-meta">{String(run.error ?? '') || 'No error'} · {String(run.finishedAt ?? '') || 'Not finished'}</div>
          </div>
          <div className="row-actions">
            {['queued', 'running', 'waiting', 'awaiting_approval'].includes(status) ? <ActionForm action="run-cancel" id={params.runId} back={back} label="Cancel" /> : null}
            {['failed', 'cancelled', 'succeeded'].includes(status) ? <ActionForm action="run-retry" id={params.runId} back={back} label="Retry" reason /> : null}
          </div>
        </div>
      </Panel>
      <Panel title="Run record" description="Full run document from the API">
        {detail.ok ? <JsonBlock value={detail.value} /> : <div className="empty">{detail.error}</div>}
      </Panel>
      <Panel title="Tool calls" description="Authorization, redaction, and execution records">
        {toolCalls.ok && toolCalls.value.length > 0 ? toolCalls.value.map((call, index) => (
          <div className="row" key={`${idOf(call)}-${index}`}>
            <div className="row-main">
              <div className="row-title">{String(record(call).toolKey ?? idOf(call))}</div>
              <div className="row-meta">{String(record(call).status ?? '')} · {idOf(call)}</div>
            </div>
          </div>
        )) : <div className="empty">{toolCalls.ok ? 'No tool calls.' : toolCalls.error}</div>}
      </Panel>
      {toolCalls.ok && toolCalls.value.length > 0 ? <Panel title="Tool call records"><JsonBlock value={toolCalls.value} /></Panel> : null}
    </>
  );
}
