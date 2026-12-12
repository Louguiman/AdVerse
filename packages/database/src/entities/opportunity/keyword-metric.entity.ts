import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('keyword_metrics')
@Index('uq_keyword_metrics_snapshot', ['workspaceId', 'keywordId', 'source', 'observedOn'], { unique: true })
@Index('idx_keyword_metrics_keyword_date', ['keywordId', 'observedOn'])
export class KeywordMetric {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'keyword_id', type: 'uuid' })
  keywordId!: string;

  @Column({ type: 'varchar', length: 80 })
  source!: string;

  @Column({ name: 'observed_on', type: 'date' })
  observedOn!: string;

  @Column({ name: 'search_volume', type: 'integer', nullable: true })
  searchVolume!: number | null;

  @Column({ name: 'difficulty', type: 'numeric', precision: 5, scale: 2, nullable: true })
  difficulty!: string | null;

  @Column({ name: 'cpc', type: 'numeric', precision: 12, scale: 4, nullable: true })
  cpc!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  currency!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
