import { ActionForm } from '@/components/action-form';
import { JsonBlock } from '@/components/json-block';
import { Notice } from '@/components/notice';
import { Panel } from '@/components/panel';
import { requireSession, safeApiFetch, withQuery } from '@/lib/api';
import { oneParam, type SearchParams } from '@/lib/page';
import { compact, idOf, record, titleOf } from '@/lib/view';

export default async function ApprovalsPage({ searchParams }: { searchParams: SearchParams }) {
  requireSession();
  const status = oneParam(searchParams.status);
  const [approvals, summary] = await Promise.all([
    safeApiFetch<unknown[]>(withQuery('/agents/approvals', { status })),
    safeApiFetch<unknown[]>('/agents/approvals'),
  ]);
  const back = status ? `/approvals?status=${encodeURIComponent(status)}` : '/approvals';
  return (
    <>
      <Notice searchParams={searchParams} />
      <h1>Approval Inbox</h1>
      <Panel title="Filter" description="Pending is the default operator view">
        <div className="panel-body">
          <form className="action-form" action="/approvals" method="GET">
            <select name="status" defaultValue={status}>
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <button type="submit">Apply</button>
          </form>
        </div>
      </Panel>
      <Panel title="Summary" description="All approvals currently visible in this workspace">
        <div className="panel-body">{summary.ok ? `${summary.value.length} total` : summary.error}</div>
      </Panel>
      <Panel title="Approvals" description="Decisions are hash-bound and audited">
        {approvals.ok && approvals.value.length > 0 ? approvals.value.map((approval, index) => {
          const row = record(approval);
          const id = idOf(approval);
          const approvalStatus = compact(row.status);
          const pending = approvalStatus === 'pending';
          const approved = approvalStatus === 'approved';
          return (
            <div className="row" key={`${id}-${index}`}>
              <div className="row-main">
                <div className="row-title">{titleOf(approval)} · {compact(row.actionType)}</div>
                <div className="row-meta code">{id} · {approvalStatus} · {compact(row.riskLevel)} · {compact(row.expiresAt)} · {compact(row.payloadHash ?? row.payload)}</div>
              </div>
              <div className="row-actions">
                <ActionForm action="approval-sweep" back={back} label="Expire due" />
                {pending ? <ActionForm action="approval-approve" id={id} back={back} label="Approve" reason /> : null}
                {pending ? <ActionForm action="approval-reject" id={id} back={back} label="Reject" reason /> : null}
                {pending ? <ActionForm action="approval-cancel" id={id} back={back} label="Cancel" reason /> : null}
                {approved ? <ActionForm action="approval-execute" id={id} back={back} label="Execute" /> : null}
              </div>
            </div>
          );
        }) : <div className="empty">{approvals.ok ? 'No approvals found.' : approvals.error}</div>}
      </Panel>
      {approvals.ok ? <Panel title="Raw approvals"><JsonBlock value={approvals.value} /></Panel> : null}
    </>
  );
}
