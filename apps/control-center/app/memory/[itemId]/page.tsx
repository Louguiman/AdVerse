import { ActionForm } from '@/components/action-form';
import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import type { SearchParams } from '@/lib/page';
import { idOf, record } from '@/lib/view';

type Props = { params: { itemId: string }; searchParams: SearchParams };

export default async function MemoryDetailPage({ params, searchParams }: Props) {
  requireSession();
  const itemId = encodeURIComponent(params.itemId);
  const detail = await safeApiFetch<unknown>(`/agent-memory/items/${itemId}`);
  const item = detail.ok ? record(detail.value) : {};
  const status = String(item.status ?? '');
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Memory Item {params.itemId}</h1>
      <Panel title="Item and access history" description="Versions, sources, and access logs are included in the API response">
        <div className="row">
          <div className="row-main">
            <div className="row-title">{String(item.key ?? idOf(detail.ok ? detail.value : null))}</div>
            <div className="row-meta">{status} · {String(item.sensitivity ?? '')} · {String(item.kind ?? '')}</div>
          </div>
          <div className="row-actions">
            {status === 'active' ? <ActionForm action="memory-status" id={params.itemId} back={`/memory/${itemId}`} label="Archive" status="archived" /> : null}
            {status === 'archived' ? <ActionForm action="memory-status" id={params.itemId} back={`/memory/${itemId}`} label="Reactivate" status="active" /> : null}
          </div>
        </div>
      </Panel>
      <Panel title="Full detail">
        {detail.ok ? <JsonBlock value={detail.value} /> : <div className="empty">{detail.error}</div>}
      </Panel>
    </>
  );
}
