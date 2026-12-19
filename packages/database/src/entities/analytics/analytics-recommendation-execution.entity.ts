import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { RecommendationExecutionStatus } from '../../enums/database.enums';

@Entity('analytics_recommendation_executions')
@Index('uq_analytics_recommendation_executions_idempotency', ['workspaceId', 'idempotencyKey'], { unique: true })
export class AnalyticsRecommendationExecution extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'recommendation_id', type: 'uuid' }) recommendationId!: string;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 180 }) idempotencyKey!: string;
  @Column({ type: 'enum', enum: RecommendationExecutionStatus, enumName: 'recommendation_execution_status_enum', default: RecommendationExecutionStatus.PENDING }) status!: RecommendationExecutionStatus;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) outcome!: Record<string, unknown>;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'requested_at', type: 'timestamptz', default: () => 'now()' }) requestedAt!: Date;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
}
