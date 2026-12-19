import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsIngestionJobStatus } from '../../enums/database.enums';

@Entity('analytics_ingestion_jobs')
@Index('uq_analytics_ingestion_jobs_workspace_key', ['workspaceId', 'idempotencyKey'], { unique: true })
export class AnalyticsIngestionJob extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'source_id', type: 'uuid', nullable: true }) sourceId!: string | null;
  @Column({ name: 'stream_id', type: 'uuid', nullable: true }) streamId!: string | null;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 180 }) idempotencyKey!: string;
  @Column({ type: 'enum', enum: AnalyticsIngestionJobStatus, enumName: 'analytics_ingestion_job_status_enum', default: AnalyticsIngestionJobStatus.REQUESTED }) status!: AnalyticsIngestionJobStatus;
  @Column({ name: 'requested_at', type: 'timestamptz', default: () => 'now()' }) requestedAt!: Date;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
  @Column({ name: 'records_received', type: 'integer', default: 0 }) recordsReceived!: number;
  @Column({ name: 'records_accepted', type: 'integer', default: 0 }) recordsAccepted!: number;
  @Column({ name: 'records_rejected', type: 'integer', default: 0 }) recordsRejected!: number;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
