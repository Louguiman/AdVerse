import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { OpportunityStatus, SearchIntent } from '../../enums/database.enums';

@Entity('opportunities')
@Index('uq_opportunities_workspace_slug', ['workspaceId', 'slug'], { unique: true })
@Index('idx_opportunities_workspace_status', ['workspaceId', 'status'])
@Index('idx_opportunities_score', ['workspaceId', 'currentScore'])
export class Opportunity extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'topic_id', type: 'uuid', nullable: true })
  topicId!: string | null;

  @Column({ name: 'primary_cluster_id', type: 'uuid', nullable: true })
  primaryClusterId!: string | null;

  @Column({ type: 'varchar', length: 180 })
  title!: string;

  @Column({ type: 'varchar', length: 180 })
  slug!: string;

  @Column({ type: 'text', nullable: true })
  summary!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  market!: string | null;

  @Column({ type: 'varchar', length: 12, default: 'en' })
  language!: string;

  @Column({ type: 'enum', enum: SearchIntent, nullable: true })
  intent!: SearchIntent | null;

  @Column({ name: 'recommended_asset_type', type: 'varchar', length: 60, nullable: true })
  recommendedAssetType!: string | null;

  @Column({ type: 'enum', enum: OpportunityStatus, default: OpportunityStatus.DISCOVERED })
  status!: OpportunityStatus;

  @Column({ name: 'current_score', type: 'numeric', precision: 5, scale: 2, nullable: true })
  currentScore!: string | null;

  @Column({ name: 'confidence_score', type: 'numeric', precision: 5, scale: 2, nullable: true })
  confidenceScore!: string | null;

  @Column({ name: 'approved_by', type: 'uuid', nullable: true })
  approvedBy!: string | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  proposition!: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'estimated_build_cost', type: 'numeric', precision: 18, scale: 2, nullable: true })
  estimatedBuildCost!: string | null;

  @Column({ name: 'estimated_monthly_operating_cost', type: 'numeric', precision: 18, scale: 2, nullable: true })
  estimatedMonthlyOperatingCost!: string | null;

  @Column({ name: 'currency_code', type: 'varchar', length: 3, nullable: true })
  currencyCode!: string | null;
}
