import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { RecommendationActionType, RecommendationExecutionStatus, RecommendationStatus } from '../../enums/database.enums';

@Entity('analytics_recommendations')
@Index('uq_analytics_recommendations_key', ['workspaceId', 'key'], { unique: true })
@Index('idx_analytics_recommendations_status', ['workspaceId', 'status', 'executionStatus', 'createdAt'])
export class AnalyticsRecommendation extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 180 }) key!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'insight_id', type: 'uuid', nullable: true }) insightId!: string | null;
  @Column({ name: 'action_type', type: 'enum', enum: RecommendationActionType, enumName: 'recommendation_action_type_enum' }) actionType!: RecommendationActionType;
  @Column({ type: 'varchar', length: 160 }) title!: string;
  @Column({ type: 'text' }) rationale!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) evidence!: Record<string, unknown>;
  @Column({ name: 'projected_impact', type: 'jsonb', default: () => "'{}'::jsonb" }) projectedImpact!: Record<string, unknown>;
  @Column({ type: 'numeric', precision: 5, scale: 4, default: '0' }) confidence!: string;
  @Column({ type: 'enum', enum: RecommendationStatus, enumName: 'recommendation_status_enum', default: RecommendationStatus.PROPOSED }) status!: RecommendationStatus;
  @Column({ name: 'proposed_by', type: 'uuid', nullable: true }) proposedBy!: string | null;
  @Column({ name: 'approved_by', type: 'uuid', nullable: true }) approvedBy!: string | null;
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true }) approvedAt!: Date | null;
  @Column({ name: 'rejected_at', type: 'timestamptz', nullable: true }) rejectedAt!: Date | null;
  @Column({ name: 'execution_status', type: 'enum', enum: RecommendationExecutionStatus, enumName: 'recommendation_execution_status_enum', default: RecommendationExecutionStatus.PENDING }) executionStatus!: RecommendationExecutionStatus;
  @Column({ name: 'executed_at', type: 'timestamptz', nullable: true }) executedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) outcome!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
