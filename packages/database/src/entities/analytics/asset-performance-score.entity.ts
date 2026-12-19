import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsScoreStatus, AssetPerformanceLifecycle } from '../../enums/database.enums';

@Entity('asset_performance_scores')
@Index('uq_asset_performance_scores_version', ['workspaceId', 'assetId', 'version'], { unique: true })
@Index('idx_asset_performance_scores_latest', ['workspaceId', 'assetId', 'status', 'computedAt'])
export class AssetPerformanceScore extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'asset_id', type: 'uuid' }) assetId!: string;
  @Column({ type: 'integer' }) version!: number;
  @Column({ type: 'numeric', precision: 5, scale: 2, default: '0' }) score!: string;
  @Column({ type: 'numeric', precision: 5, scale: 4, default: '0' }) confidence!: string;
  @Column({ name: 'data_completeness', type: 'numeric', precision: 5, scale: 4, default: '0' }) dataCompleteness!: string;
  @Column({ type: 'enum', enum: AssetPerformanceLifecycle, enumName: 'asset_performance_lifecycle_enum', default: AssetPerformanceLifecycle.DISCOVER }) lifecycle!: AssetPerformanceLifecycle;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) components!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) evidence!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsScoreStatus, enumName: 'analytics_score_status_enum', default: AnalyticsScoreStatus.ACTIVE }) status!: AnalyticsScoreStatus;
  @Column({ name: 'computed_at', type: 'timestamptz', default: () => 'now()' }) computedAt!: Date;
}
