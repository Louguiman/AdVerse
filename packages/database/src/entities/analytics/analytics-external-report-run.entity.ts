import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsExternalReportRunStatus, AnalyticsFeedKind } from '../../enums/database.enums';

@Entity('analytics_external_report_runs')
@Index('uq_analytics_external_report_runs', ['workspaceId', 'connectionId', 'providerKey', 'feedKind', 'windowStart', 'windowEnd'], { unique: true })
@Index('idx_analytics_external_report_runs_window', ['workspaceId', 'feedKind', 'windowStart', 'windowEnd'])
export class AnalyticsExternalReportRun extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'connection_id', type: 'uuid' }) connectionId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'feed_kind', type: 'enum', enum: AnalyticsFeedKind, enumName: 'analytics_feed_kind_enum' }) feedKind!: AnalyticsFeedKind;
  @Column({ name: 'window_start', type: 'timestamptz' }) windowStart!: Date;
  @Column({ name: 'window_end', type: 'timestamptz' }) windowEnd!: Date;
  @Column({ type: 'enum', enum: AnalyticsExternalReportRunStatus, enumName: 'analytics_external_report_run_status_enum', default: AnalyticsExternalReportRunStatus.REQUESTED }) status!: AnalyticsExternalReportRunStatus;
  @Column({ name: 'records_count', type: 'integer', default: 0 }) recordsCount!: number;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'requested_at', type: 'timestamptz', default: () => 'now()' }) requestedAt!: Date;
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true }) startedAt!: Date | null;
  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true }) finishedAt!: Date | null;
}
