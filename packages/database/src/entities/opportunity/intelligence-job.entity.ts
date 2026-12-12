import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('intelligence_jobs')
@Index('idx_intelligence_jobs_status', ['workspaceId', 'status', 'createdAt'])
export class IntelligenceJob extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'job_type', type: 'varchar', length: 60 }) jobType!: string;
  @Column({ type: 'varchar', length: 30, default: 'queued' }) status!: string;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 160, nullable: true }) idempotencyKey!: string | null;
  @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId!: string | null;
  @Column({ name: 'opportunity_id', type: 'uuid', nullable: true }) opportunityId!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ type: 'jsonb', nullable: true }) result!: Record<string, unknown> | null;
  @Column({ type: 'text', nullable: true }) error!: string | null;
  @Column({ type: 'integer', default: 0 }) attempts!: number;
  @Column({ name: 'max_attempts', type: 'integer', default: 3 }) maxAttempts!: number;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
}
