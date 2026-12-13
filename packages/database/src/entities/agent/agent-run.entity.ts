import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentRunStatus } from '../../enums/database.enums';

@Entity('agent_runs')
@Index('uq_agent_runs_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_runs_workspace_status', ['workspaceId', 'status'])
@Index('idx_agent_runs_workspace_agent', ['workspaceId', 'agentDefinitionId'])
@Index('idx_agent_runs_workspace_version', ['workspaceId', 'agentVersionId'])
@Index('idx_agent_runs_workspace_idempotency', ['workspaceId', 'idempotencyKey'], { unique: true, where: 'idempotency_key IS NOT NULL' })
export class AgentRun extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'agent_definition_id', type: 'uuid', nullable: true }) agentDefinitionId!: string | null;
  @Column({ name: 'agent_version_id', type: 'uuid' }) agentVersionId!: string;
  @Column({ type: 'enum', enum: AgentRunStatus, default: AgentRunStatus.QUEUED }) status!: AgentRunStatus;
  @Column({ type: 'varchar', length: 64, default: 'manual' }) trigger!: string;
  @Column({ type: 'varchar', length: 80, nullable: true }) goal!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) input!: Record<string, unknown>;
  @Column({ type: 'jsonb', nullable: true }) output!: Record<string, unknown> | null;
  @Column({ type: 'text', nullable: true }) error!: string | null;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 180, nullable: true }) idempotencyKey!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
