import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch } from '@/lib/api';
import { oneParam, type SearchParams } from '@/lib/page';
import { array, compact, idOf, record, titleOf } from '@/lib/view';

export default async function MemoryPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const query = oneParam(searchParams.q).trim();
  const items = query
    ? await safeApiFetch<unknown>('/agent-memory/query', { method: 'POST', body: JSON.stringify({ query, limit: 20 }) })
    : await safeApiFetch<unknown[]>('/agent-memory/items');
  const rows: unknown[] = query
    ? array(record(items.ok ? items.value : null).results)
    : items.ok ? array(items.value) : [];
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Memory Explorer</h1>
      <Panel title="Search" description="Quarantine and sensitivity filtering are enforced by the API">
        <div className="panel-body">
          <form className="action-form" action="/memory" method="GET">
            <input name="q" defaultValue={query} placeholder="Semantic query" />
            <button type="submit">Search</button>
          </form>
        </div>
      </Panel>
      <Panel title={query ? 'Query results' : 'Memory items'} description="Open an item for versions, sources, and access logs">
        {items.ok && rows.length > 0 ? rows.map((item, index) => {
          const row = record(item);
          const id = idOf(item);
          return (
            <div className="row" key={`${id}-${index}`}>
              <div className="row-main">
                <div className="row-title"><Link href={`/memory/${encodeURIComponent(id)}`}>{titleOf(item)}</Link></div>
                <div className="row-meta">{compact(row.kind)} · {compact(row.sensitivity)} · {compact(row.status)} · {compact(row.promptInjectionSuspected)}</div>
              </div>
              {!query ? <ActionForm action="memory-status" id={id} back="/memory" label="Archive" status="archived" /> : null}
            </div>
          );
        }) : <div className="empty">{items.ok ? 'No memory items found.' : items.error}</div>}
      </Panel>
      {items.ok ? <Panel title="Raw response"><JsonBlock value={items.value} /></Panel> : null}
    </>
  );
}
