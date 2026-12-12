import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('opportunity_scores')
@Index('idx_opportunity_scores_opportunity', ['opportunityId', 'createdAt'])
export class OpportunityScore {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ name: 'model_version', type: 'varchar', length: 60 })
  modelVersion!: string;

  @Column({ name: 'total_score', type: 'numeric', precision: 5, scale: 2 })
  totalScore!: string;

  @Column({ name: 'demand_score', type: 'numeric', precision: 5, scale: 2 })
  demandScore!: string;

  @Column({ name: 'monetization_score', type: 'numeric', precision: 5, scale: 2 })
  monetizationScore!: string;

  @Column({ name: 'competition_score', type: 'numeric', precision: 5, scale: 2 })
  competitionScore!: string;

  @Column({ name: 'intent_score', type: 'numeric', precision: 5, scale: 2 })
  intentScore!: string;

  @Column({ name: 'execution_score', type: 'numeric', precision: 5, scale: 2 })
  executionScore!: string;

  @Column({ name: 'fit_score', type: 'numeric', precision: 5, scale: 2 })
  fitScore!: string;

  @Column({ name: 'confidence_score', type: 'numeric', precision: 5, scale: 2, nullable: true })
  confidenceScore!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  factors!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'scoring_version', type: 'varchar', length: 30, default: '1.0.0' })
  scoringVersion!: string;

  @Column({ name: 'risk_level', type: 'varchar', length: 20, default: 'unassessed' })
  riskLevel!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  explanations!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  inputs!: Record<string, unknown>;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
