import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { ExperimentStatus } from '../../enums/database.enums';

@Entity('analytics_experiments')
@Index('uq_analytics_experiments_key', ['workspaceId', 'key'], { unique: true })
export class AnalyticsExperiment extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'text' }) hypothesis!: string;
  @Column({ type: 'enum', enum: ExperimentStatus, enumName: 'experiment_status_enum', default: ExperimentStatus.DRAFT }) status!: ExperimentStatus;
  @Column({ name: 'primary_metric', type: 'varchar', length: 80 }) primaryMetric!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) guardrails!: unknown[];
  @Column({ name: 'sample_size', type: 'integer', default: 100 }) sampleSize!: number;
  @Column({ name: 'traffic_split', type: 'numeric', precision: 5, scale: 4, default: '0.5000' }) trafficSplit!: string;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true }) endedAt!: Date | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
