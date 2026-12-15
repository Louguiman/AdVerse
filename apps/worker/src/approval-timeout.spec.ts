import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource } from '@adverse/database';
import { expireDueApprovals } from './approval-timeout';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(
    `INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`,
    [workspaceId, `Approval ${slug}`, slug],
  );
  return workspaceId;
}

async function insertApproval(workspaceId: string, status: string, expiresAt: Date | null): Promise<string> {
  const id = randomUUID();
  await AppDataSource.query(
    `INSERT INTO agent_approvals (id,workspace_id,action_type,resource_type,status,payload,payload_hash,expires_at,metadata)
     VALUES ($1,$2,'test.action','test_resource',$3,'{}'::jsonb,$4,$5,'{}'::jsonb)`,
    [id, workspaceId, status, `hash-${id.slice(0, 8)}`, expiresAt],
  );
  return id;
}

async function readApproval(id: string) {
  return (await AppDataSource.query(
    `SELECT status, decided_at, decision_reason FROM agent_approvals WHERE id = $1`,
    [id],
  ))[0];
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`timeout-${randomUUID().slice(0, 8)}`);
  const otherWorkspaceId = await insertWorkspace(`timeout-other-${randomUUID().slice(0, 8)}`);
  try {
    const dueId = await insertApproval(workspaceId, 'pending', new Date(Date.now() - 60_000));
    const futureId = await insertApproval(workspaceId, 'pending', new Date(Date.now() + 60 * 60 * 1000));
    const nullExpiryId = await insertApproval(workspaceId, 'pending', null);
    const approvedId = await insertApproval(workspaceId, 'approved', new Date(Date.now() - 60_000));
    const otherDueId = await insertApproval(otherWorkspaceId, 'pending', new Date(Date.now() - 60_000));

    const result = await expireDueApprovals({ workspaceId, limit: 10 });
    assert.equal(result.expired, 1);
    assert.deepEqual(result.approvalIds, [dueId]);

    const due = await readApproval(dueId);
    assert.equal(due.status, 'expired');
    assert.ok(due.decided_at);
    assert.equal(due.decision_reason, 'expired by timeout worker');
    assert.equal((await readApproval(futureId)).status, 'pending');
    assert.equal((await readApproval(nullExpiryId)).status, 'pending');
    assert.equal((await readApproval(approvedId)).status, 'approved');
    assert.equal((await readApproval(otherDueId)).status, 'pending');

    const events = await AppDataSource.query(
      `SELECT event_type, payload FROM agent_approval_events WHERE approval_id = $1`,
      [dueId],
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].event_type, 'expired');
    assert.equal(events[0].payload.by, 'timeout_worker');

    const audits = await AppDataSource.query(
      `SELECT metadata FROM audit_logs WHERE workspace_id = $1 AND action = 'agent_approval.expired_sweep' AND resource_id IS NULL`,
      [workspaceId],
    );
    assert.equal(audits.length, 1);
    assert.equal(audits[0].metadata.expired, 1);

    const outbox = await AppDataSource.query(
      `SELECT event_type, payload FROM outbox_events WHERE aggregate_id = $1 AND event_type = 'agent.approval_expired'`,
      [dueId],
    );
    assert.equal(outbox.length, 1);
    assert.equal(outbox[0].payload.approvalId, dueId);

    assert.equal((await expireDueApprovals({ workspaceId })).expired, 0);
    console.log('approval timeout spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceId, otherWorkspaceId]]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
