import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationSyncRunStatus } from '../../enums/database.enums';

@Entity('monetization_sync_runs')
@Index('uq_monetization_sync_runs_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_monetization_sync_runs_workspace_key', ['workspaceId', 'idempotencyKey'], { unique: true })
@Index('idx_monetization_sync_runs_workspace_account', ['workspaceId', 'providerAccountId', 'createdAt'])
export class MonetizationSyncRun extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_account_id', type: 'uuid' }) providerAccountId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'idempotency_key', type: 'varchar', length: 200 }) idempotencyKey!: string;
  @Column({ name: 'window_start', type: 'timestamptz' }) windowStart!: Date;
  @Column({ name: 'window_end', type: 'timestamptz' }) windowEnd!: Date;
  @Column({ type: 'enum', enum: MonetizationSyncRunStatus, enumName: 'monetization_sync_run_status_enum', default: MonetizationSyncRunStatus.REQUESTED }) status!: MonetizationSyncRunStatus;
  @Column({ name: 'last_cursor_at', type: 'timestamptz', nullable: true }) lastCursorAt!: Date | null;
  @Column({ name: 'events_received', type: 'integer', default: 0 }) eventsReceived!: number;
  @Column({ name: 'events_ingested', type: 'integer', default: 0 }) eventsIngested!: number;
  @Column({ name: 'events_deduped', type: 'integer', default: 0 }) eventsDeduped!: number;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'requested_by', type: 'uuid', nullable: true }) requestedBy!: string | null;
  @Column({ name: 'requested_event_id', type: 'uuid', nullable: true }) requestedEventId!: string | null;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
