import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentRunStepStatus } from '../../enums/database.enums';

@Entity('agent_run_steps')
@Index('uq_agent_run_steps_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_agent_run_steps_run_step', ['workspaceId', 'runId', 'stepIndex'], { unique: true })
export class AgentRunStep extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid' }) runId!: string;
  @Column({ name: 'step_index', type: 'int' }) stepIndex!: number;
  @Column({ type: 'varchar', length: 80 }) type!: string;
  @Column({ type: 'varchar', length: 160, nullable: true }) name!: string | null;
  @Column({ type: 'enum', enum: AgentRunStepStatus, default: AgentRunStepStatus.QUEUED }) status!: AgentRunStepStatus;
  @Column({ type: 'jsonb', nullable: true }) input!: Record<string, unknown> | null;
  @Column({ type: 'jsonb', nullable: true }) output!: Record<string, unknown> | null;
  @Column({ type: 'text', nullable: true }) error!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
}
