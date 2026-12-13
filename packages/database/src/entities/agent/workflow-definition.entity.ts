import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('workflow_definitions')
@Index('uq_workflow_definitions_workspace_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_workflow_definitions_id_workspace', ['workspaceId', 'id'], { unique: true })
export class WorkflowDefinition extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 120 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ name: 'graph_key', type: 'varchar', length: 120 }) graphKey!: string;
  @Column({ type: 'varchar', length: 30, default: 'active' }) status!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
