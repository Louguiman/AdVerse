import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('opportunity_evidence')
@Index('idx_opportunity_evidence_opportunity', ['opportunityId', 'createdAt'])
export class OpportunityEvidence {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'opportunity_id', type: 'uuid' })
  opportunityId!: string;

  @Column({ name: 'signal_id', type: 'uuid', nullable: true })
  signalId!: string | null;

  @Column({ name: 'evidence_type', type: 'varchar', length: 80 })
  evidenceType!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  title!: string | null;

  @Column({ name: 'source_url', type: 'text', nullable: true })
  sourceUrl!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  payload!: Record<string, unknown>;

  @Column({ name: 'source_name', type: 'varchar', length: 180, nullable: true })
  sourceName!: string | null;

  @Column({ type: 'text', nullable: true })
  excerpt!: string | null;

  @Column({ name: 'content_hash', type: 'varchar', length: 128, nullable: true })
  contentHash!: string | null;

  @Column({ name: 'verification_status', type: 'varchar', length: 20, default: 'unverified' })
  verificationStatus!: string;

  @Column({ name: 'observed_at', type: 'timestamptz', default: () => 'now()' })
  observedAt!: Date;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt!: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
