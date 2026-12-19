import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsSourceStatus } from '../../enums/database.enums';

@Entity('analytics_connections')
@Index('uq_analytics_connections_workspace_key', ['workspaceId', 'key'], { unique: true })
export class AnalyticsConnection extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'source_id', type: 'uuid' }) sourceId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'enum', enum: AnalyticsSourceStatus, enumName: 'analytics_source_status_enum', default: AnalyticsSourceStatus.DRAFT }) status!: AnalyticsSourceStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ name: 'secret_ref', type: 'varchar', length: 200, nullable: true }) secretRef!: string | null;
  @Column({ name: 'last_connected_at', type: 'timestamptz', nullable: true }) lastConnectedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
