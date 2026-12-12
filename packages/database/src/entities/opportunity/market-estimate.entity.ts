import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('market_estimates')
@Index('idx_market_estimate_history', ['workspaceId', 'opportunityId', 'createdAt'])
export class MarketEstimate extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ name: 'metric_key', type: 'varchar', length: 80 })
  metricKey!: string;

  @Column({ type: 'numeric', precision: 20, scale: 4 })
  value!: string;

  @Column({ type: 'varchar', length: 30 })
  unit!: string;

  @Column({ name: 'currency_code', type: 'varchar', length: 3, nullable: true })
  currencyCode!: string | null;

  @Column({ type: 'varchar', length: 20 })
  scenario!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  assumptions!: Record<string, unknown>;

  @Column({ name: 'source_evidence_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  sourceEvidenceIds!: string[];
}
