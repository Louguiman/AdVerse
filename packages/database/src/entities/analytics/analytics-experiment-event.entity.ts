import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { ExperimentEventType } from '../../enums/database.enums';

@Entity('analytics_experiment_events')
@Index('uq_analytics_experiment_events_dedupe', ['experimentId', 'variantId', 'subjectKey', 'eventType'], { unique: true })
@Index('idx_analytics_experiment_events_window', ['workspaceId', 'experimentId', 'eventType', 'occurredAt'])
export class AnalyticsExperimentEvent extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'experiment_id', type: 'uuid' }) experimentId!: string;
  @Column({ name: 'variant_id', type: 'uuid' }) variantId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'subject_key', type: 'varchar', length: 180 }) subjectKey!: string;
  @Column({ name: 'event_type', type: 'enum', enum: ExperimentEventType, enumName: 'experiment_event_type_enum' }) eventType!: ExperimentEventType;
  @Column({ name: 'metric_value', type: 'numeric', precision: 24, scale: 6, nullable: true }) metricValue!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' }) occurredAt!: Date;
}
