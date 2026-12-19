import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('analytics_collector_rate_limits')
@Index('uq_analytics_collector_rate_limits_workspace_source_window', ['workspaceId', 'sourceId', 'windowStart'], { unique: true })
export class AnalyticsCollectorRateLimit extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'source_id', type: 'uuid' }) sourceId!: string;
  @Column({ name: 'window_start', type: 'timestamptz' }) windowStart!: Date;
  @Column({ name: 'event_count', type: 'integer', default: 0 }) eventCount!: number;
}
