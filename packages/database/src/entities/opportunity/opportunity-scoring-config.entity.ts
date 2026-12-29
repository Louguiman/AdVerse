import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import type { OpportunityScoreWeights } from '../../lib/opportunity-scoring';

@Entity('opportunity_scoring_configs')
@Index('uq_opportunity_scoring_config_version', ['workspaceId', 'key', 'version'], { unique: true })
@Index('uq_opportunity_scoring_config_active', ['workspaceId', 'key'], { unique: true, where: 'is_active = true' })
@Index('idx_opportunity_scoring_configs_workspace', ['workspaceId', 'key', 'isActive'])
export class OpportunityScoringConfig extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 60, default: 'default' })
  key!: string;

  @Column({ type: 'varchar', length: 30 })
  version!: string;

  @Column({ type: 'jsonb' })
  weights!: OpportunityScoreWeights;

  @Column({ name: 'stale_total_penalty_points', type: 'numeric', precision: 5, scale: 2, default: 5 })
  staleTotalPenaltyPoints!: string;

  @Column({ name: 'stale_after_days', type: 'integer', default: 45 })
  staleAfterDays!: number;

  @Column({ name: 'risk_low_threshold', type: 'numeric', precision: 5, scale: 2, default: 70 })
  riskLowThreshold!: string;

  @Column({ name: 'risk_medium_threshold', type: 'numeric', precision: 5, scale: 2, default: 50 })
  riskMediumThreshold!: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
