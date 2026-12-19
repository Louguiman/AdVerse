import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('analytics_aggregates')
@Index('uq_analytics_aggregates_dimensions', ['workspaceId', 'streamId', 'metricKey', 'dimensionKey', 'bucketStart', 'currency'], { unique: true })
@Index('idx_analytics_aggregates_window', ['workspaceId', 'streamId', 'metricKey', 'bucketStart'])
export class AnalyticsAggregate extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'stream_id', type: 'uuid' }) streamId!: string;
  @Column({ name: 'metric_key', type: 'varchar', length: 80 }) metricKey!: string;
  @Column({ name: 'dimension_key', type: 'varchar', length: 180, default: 'all' }) dimensionKey!: string;
  @Column({ name: 'bucket_start', type: 'timestamptz' }) bucketStart!: Date;
  @Column({ type: 'numeric', precision: 24, scale: 6, default: '0' }) value!: string;
  @Column({ name: 'events_count', type: 'integer', default: 0 }) eventsCount!: number;
  @Column({ type: 'varchar', length: 8, default: '' }) currency!: string;
}
