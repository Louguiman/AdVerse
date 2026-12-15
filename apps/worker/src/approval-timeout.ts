import { AppDataSource } from '@adverse/database';

export interface ExpireDueApprovalsOptions {
  workspaceId?: string;
  now?: Date;
  limit?: number;
}

export interface ExpireDueApprovalsResult {
  expired: number;
  approvalIds: string[];
}

interface DueApprovalRow {
  id: string;
  workspaceId: string;
  actionType: string;
  payloadHash: string;
}

export async function expireDueApprovals(options: ExpireDueApprovalsOptions = {}): Promise<ExpireDueApprovalsResult> {
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 500);
  return AppDataSource.transaction(async (manager) => {
    const updateResult = await manager.query(
      `UPDATE agent_approvals
       SET status = 'expired',
           decided_at = $1,
           decision_reason = 'expired by timeout worker',
           updated_at = now()
       WHERE id IN (
         SELECT id FROM agent_approvals
         WHERE status = 'pending'
           AND deleted_at IS NULL
           AND expires_at IS NOT NULL
           AND expires_at <= $1
           AND ($2::uuid IS NULL OR workspace_id = $2::uuid)
         ORDER BY expires_at ASC
         LIMIT $3
         FOR UPDATE SKIP LOCKED
       )
       AND status = 'pending'
       RETURNING id, workspace_id AS "workspaceId", action_type AS "actionType", payload_hash AS "payloadHash"`,
       [now, options.workspaceId ?? null, limit],
    ) as unknown;
    const rows = Array.isArray(updateResult) && Array.isArray(updateResult[0])
      ? updateResult[0] as DueApprovalRow[]
      : updateResult as DueApprovalRow[];

    for (const row of rows) {
      await manager.query(
        `INSERT INTO agent_approval_events (workspace_id,approval_id,event_type,actor_id,payload)
         VALUES ($1,$2,'expired',NULL,$3::jsonb)`,
        [row.workspaceId, row.id, JSON.stringify({ by: 'timeout_worker', expiredAt: now.toISOString() })],
      );
      await manager.query(
        `INSERT INTO outbox_events (workspace_id,event_type,aggregate_type,aggregate_id,payload)
         VALUES ($1,'agent.approval_expired','agent_approval',$2,$3::jsonb)`,
        [row.workspaceId, row.id, JSON.stringify({ approvalId: row.id, actionType: row.actionType, payloadHash: row.payloadHash })],
      );
    }

    if (rows.length > 0) {
      await manager.query(
        `INSERT INTO audit_logs (workspace_id,actor_id,action,resource_type,resource_id,metadata)
         VALUES ($1,NULL,'agent_approval.expired_sweep','agent_approval',NULL,$2::jsonb)`,
        [options.workspaceId ?? null, JSON.stringify({ expired: rows.length, by: 'timeout_worker' })],
      );
    }

    return { expired: rows.length, approvalIds: rows.map((row) => row.id) };
  });
}
