import { ActionForm } from '@/components/action-form';
import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { record } from '@/lib/view';

type Props = { params: { runId: string }; searchParams: SearchParams };

export default async function WorkflowRunDetailPage({ params, searchParams }: Props) {
  requireSession();
  const runId = encodeURIComponent(params.runId);
  const back = `/workflow-runs/${runId}`;
  const detail = await safeApiFetch<unknown>(`/workflow-runs/${runId}`);
  const run = detail.ok ? record(detail.value) : {};
  const status = String(run.status ?? '');
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Workflow Run {params.runId}</h1>
      <Panel title="Status and actions" description="Resume and cancel are audited API actions">
        <div className="row">
          <div className="row-main">
            <div className="row-title">{status || 'unknown'}</div>
            <div className="row-meta">{String(run.currentNode ?? '')} · {String(run.error ?? '') || 'No error'}</div>
          </div>
          <div className="row-actions">
            {['waiting'].includes(status) ? <ActionForm action="workflow-resume" id={params.runId} back={back} label="Resume" /> : null}
            {['queued', 'running', 'waiting'].includes(status) ? <ActionForm action="workflow-cancel" id={params.runId} back={back} label="Cancel" /> : null}
          </div>
        </div>
      </Panel>
      <Panel title="Run and checkpoints" description="Full workflow run document from the API">
        {detail.ok ? <JsonBlock value={detail.value} /> : <div className="empty">{detail.error}</div>}
      </Panel>
    </>
  );
}
