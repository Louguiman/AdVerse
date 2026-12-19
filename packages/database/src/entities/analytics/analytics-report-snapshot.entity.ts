import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsFeedKind, AnalyticsReportScope, AnalyticsReportSnapshotStatus } from '../../enums/database.enums';

@Entity('analytics_report_snapshots')
@Index('uq_analytics_report_snapshots_request', ['workspaceId', 'requestKey'], { unique: true })
@Index('idx_analytics_report_snapshots_scope', ['workspaceId', 'scope', 'feedKind', 'windowStart', 'windowEnd'])
export class AnalyticsReportSnapshot extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'request_key', type: 'varchar', length: 220 }) requestKey!: string;
  @Column({ type: 'enum', enum: AnalyticsReportScope, enumName: 'analytics_report_scope_enum' }) scope!: AnalyticsReportScope;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ name: 'portfolio_id', type: 'uuid', nullable: true }) portfolioId!: string | null;
  @Column({ name: 'feed_kind', type: 'enum', enum: AnalyticsFeedKind, enumName: 'analytics_feed_kind_enum' }) feedKind!: AnalyticsFeedKind;
  @Column({ name: 'window_start', type: 'timestamptz' }) windowStart!: Date;
  @Column({ name: 'window_end', type: 'timestamptz' }) windowEnd!: Date;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) filters!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) data!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsReportSnapshotStatus, enumName: 'analytics_report_snapshot_status_enum', default: AnalyticsReportSnapshotStatus.RUNNING }) status!: AnalyticsReportSnapshotStatus;
  @Column({ name: 'error_message', type: 'text', nullable: true }) errorMessage!: string | null;
  @Column({ name: 'generated_at', type: 'timestamptz', nullable: true }) generatedAt!: Date | null;
}
