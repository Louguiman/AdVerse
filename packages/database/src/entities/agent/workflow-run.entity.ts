import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('workflow_runs')
@Index('uq_workflow_runs_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_workflow_runs_workspace_status', ['workspaceId', 'status'])
export class WorkflowRun extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'definition_id', type: 'uuid' }) definitionId!: string;
  @Column({ type: 'varchar', length: 30, default: 'queued' }) status!: string;
  @Column({ name: 'current_node', type: 'varchar', length: 120, nullable: true }) currentNode!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) input!: Record<string, unknown>;
  @Column({ type: 'jsonb', nullable: true }) output!: Record<string, unknown> | null;
  @Column({ type: 'text', nullable: true }) error!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
