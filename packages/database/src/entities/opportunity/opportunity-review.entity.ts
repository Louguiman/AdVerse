import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('opportunity_reviews')
@Index('idx_opportunity_reviews_opportunity', ['opportunityId', 'createdAt'])
export class OpportunityReview {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ name: 'reviewer_id', type: 'uuid', nullable: true })
  reviewerId!: string | null;

  @Column({ type: 'varchar', length: 40 })
  decision!: string;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'score_snapshot_id', type: 'uuid', nullable: true })
  scoreSnapshotId!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  conditions!: Record<string, unknown>;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
