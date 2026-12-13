import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('workflow_checkpoints')
@Index('uq_workflow_checkpoints_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_workflow_checkpoints_run_seq', ['workspaceId', 'runId', 'sequence'])
export class WorkflowCheckpoint extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid' }) runId!: string;
  @Column({ type: 'int' }) sequence!: number;
  @Column({ name: 'node_key', type: 'varchar', length: 120, nullable: true }) nodeKey!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) state!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
