import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { RecommendationApprovalDecision } from '../../enums/database.enums';

@Entity('analytics_recommendation_approvals')
export class AnalyticsRecommendationApproval extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'recommendation_id', type: 'uuid' }) recommendationId!: string;
  @Column({ type: 'enum', enum: RecommendationApprovalDecision, enumName: 'recommendation_approval_decision_enum' }) decision!: RecommendationApprovalDecision;
  @Column({ name: 'actor_id', type: 'uuid' }) actorId!: string;
  @Column({ type: 'text', nullable: true }) note!: string | null;
  @Column({ name: 'decided_at', type: 'timestamptz', default: () => 'now()' }) decidedAt!: Date;
}
