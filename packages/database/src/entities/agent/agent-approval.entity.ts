import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

export enum AgentApprovalStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  CANCELLED = 'cancelled',
}

@Entity('agent_approvals')
@Index('uq_agent_approvals_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_approvals_workspace_status', ['workspaceId', 'status'])
export class AgentApproval extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid', nullable: true }) runId!: string | null;
  @Column({ name: 'tool_call_id', type: 'uuid', nullable: true }) toolCallId!: string | null;
  @Column({ name: 'action_type', type: 'varchar', length: 120 }) actionType!: string;
  @Column({ name: 'resource_type', type: 'varchar', length: 80 }) resourceType!: string;
  @Column({ name: 'resource_id', type: 'varchar', length: 120, nullable: true }) resourceId!: string | null;
  @Column({ type: 'enum', enum: AgentApprovalStatus, enumName: 'agent_approval_status_enum', default: AgentApprovalStatus.PENDING }) status!: AgentApprovalStatus;
  @Column({ name: 'risk_level', type: 'varchar', length: 20, default: 'high' }) riskLevel!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ name: 'payload_hash', type: 'varchar', length: 64 }) payloadHash!: string;
  @Column({ type: 'text', nullable: true }) reason!: string | null;
  @Column({ name: 'decision_reason', type: 'text', nullable: true }) decisionReason!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ name: 'decided_by', type: 'uuid', nullable: true }) decidedBy!: string | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true }) decidedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
