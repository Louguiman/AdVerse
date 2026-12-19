import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsInsightKind, AnalyticsInsightStatus } from '../../enums/database.enums';

@Entity('analytics_insights')
@Index('uq_analytics_insights_key', ['workspaceId', 'insightKey'], { unique: true })
@Index('idx_analytics_insights_status', ['workspaceId', 'status', 'kind', 'detectedAt'])
export class AnalyticsInsight extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'insight_key', type: 'varchar', length: 180 }) insightKey!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'enum', enum: AnalyticsInsightKind, enumName: 'analytics_insight_kind_enum' }) kind!: AnalyticsInsightKind;
  @Column({ type: 'enum', enum: AnalyticsInsightStatus, enumName: 'analytics_insight_status_enum', default: AnalyticsInsightStatus.OPEN }) status!: AnalyticsInsightStatus;
  @Column({ type: 'varchar', length: 20, default: 'info' }) severity!: string;
  @Column({ type: 'varchar', length: 160 }) title!: string;
  @Column({ type: 'text' }) summary!: string;
  @Column({ name: 'metric_key', type: 'varchar', length: 80, nullable: true }) metricKey!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) evidence!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'detected_at', type: 'timestamptz', default: () => 'now()' }) detectedAt!: Date;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
}
