import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

export type AgentToolCallStatus = 'requested' | 'authorized' | 'executing' | 'succeeded' | 'failed' | 'denied';

@Entity('agent_tool_calls')
@Index('uq_agent_tool_calls_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_agent_tool_calls_workspace_idempotency', ['workspaceId', 'idempotencyKey'], { unique: true })
@Index('idx_agent_tool_calls_workspace_run', ['workspaceId', 'runId'])
export class AgentToolCall extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid', nullable: true }) runId!: string | null;
  @Column({ name: 'step_id', type: 'uuid', nullable: true }) stepId!: string | null;
  @Column({ name: 'tool_definition_id', type: 'uuid', nullable: true }) toolDefinitionId!: string | null;
  @Column({ name: 'tool_key', type: 'varchar', length: 120 }) toolKey!: string;
  @Column({ type: 'varchar', length: 30, default: 'requested' }) status!: AgentToolCallStatus;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 180 }) idempotencyKey!: string;
  @Column({ name: 'input_redacted', type: 'jsonb', default: () => "'{}'::jsonb" }) inputRedacted!: Record<string, unknown>;
  @Column({ name: 'output_redacted', type: 'jsonb', nullable: true }) outputRedacted!: Record<string, unknown> | null;
  @Column({ name: 'error_code', type: 'varchar', length: 120, nullable: true }) errorCode!: string | null;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ name: 'approved_by', type: 'uuid', nullable: true }) approvedBy!: string | null;
  @Column({ name: 'approval_id', type: 'uuid', nullable: true }) approvalId!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
