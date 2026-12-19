import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { ExperimentStatus } from '../../enums/database.enums';

@Entity('analytics_experiment_variants')
@Index('uq_analytics_experiment_variants_key', ['experimentId', 'key'], { unique: true })
export class AnalyticsExperimentVariant extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'experiment_id', type: 'uuid' }) experimentId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ name: 'is_control', type: 'boolean', default: false }) isControl!: boolean;
  @Column({ type: 'numeric', precision: 5, scale: 4, default: '0.5000' }) allocation!: string;
  @Column({ type: 'enum', enum: ExperimentStatus, enumName: 'experiment_status_enum', default: ExperimentStatus.DRAFT }) status!: ExperimentStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
}
