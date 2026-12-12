import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('competitor_observations')
@Index('idx_competitor_obs_opportunity', ['opportunityId', 'observedAt'])
export class CompetitorObservation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'varchar', length: 255 })
  competitor!: string;

  @Column({ name: 'competitor_url', type: 'text', nullable: true })
  competitorUrl!: string | null;

  @Column({ name: 'competitor_type', type: 'varchar', length: 50, default: 'unknown' })
  competitorType!: string;

  @Column({ name: 'page_url', type: 'text', nullable: true })
  pageUrl!: string | null;

  @Column({ name: 'estimated_traffic', type: 'bigint', nullable: true })
  estimatedTraffic!: string | null;

  @Column({ name: 'content_depth_score', type: 'smallint', nullable: true })
  contentDepthScore!: number | null;

  @Column({ name: 'observed_features', type: 'jsonb', default: () => "'[]'::jsonb" })
  observedFeatures!: string[];

  @Column({ name: 'observed_at', type: 'timestamptz' })
  observedAt!: Date;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metrics!: Record<string, unknown>;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
