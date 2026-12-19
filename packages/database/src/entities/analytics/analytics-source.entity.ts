import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsSourceKind, AnalyticsSourceStatus } from '../../enums/database.enums';

@Entity('analytics_sources')
@Index('uq_analytics_sources_workspace_key', ['workspaceId', 'key'], { unique: true })
export class AnalyticsSource extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: AnalyticsSourceKind, enumName: 'analytics_source_kind_enum' }) kind!: AnalyticsSourceKind;
  @Column({ type: 'enum', enum: AnalyticsSourceStatus, enumName: 'analytics_source_status_enum', default: AnalyticsSourceStatus.DRAFT }) status!: AnalyticsSourceStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ name: 'secret_ref', type: 'varchar', length: 200, nullable: true }) secretRef!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
