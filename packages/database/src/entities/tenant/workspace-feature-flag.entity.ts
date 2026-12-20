import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('workspace_feature_flags')
@Index('uq_workspace_feature_flags_key', ['workspaceId', 'key'], { unique: true })
export class WorkspaceFeatureFlag extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 100 }) key!: string;
  @Column({ type: 'boolean', default: false }) enabled!: boolean;
  @Column({ type: 'numeric', precision: 5, scale: 4, default: '1.0000' }) rollout!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
