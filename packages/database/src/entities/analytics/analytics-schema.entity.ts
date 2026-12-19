import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsSchemaStatus } from '../../enums/database.enums';

@Entity('analytics_schemas')
@Index('uq_analytics_schemas_workspace_stream_version', ['workspaceId', 'streamId', 'version'], { unique: true })
export class AnalyticsSchema extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'stream_id', type: 'uuid' }) streamId!: string;
  @Column({ type: 'integer' }) version!: number;
  @Column({ name: 'json_schema', type: 'jsonb' }) jsonSchema!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsSchemaStatus, enumName: 'analytics_schema_status_enum', default: AnalyticsSchemaStatus.DRAFT }) status!: AnalyticsSchemaStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'activated_at', type: 'timestamptz', nullable: true }) activatedAt!: Date | null;
}
