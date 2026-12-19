import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AnalyticsMetricStatus, AnalyticsMetricValueType } from '../../enums/database.enums';

@Entity('analytics_metric_definitions')
@Index('uq_analytics_metric_definitions_workspace_key_version', ['workspaceId', 'key', 'version'], { unique: true })
export class AnalyticsMetricDefinition extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'integer' }) version!: number;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ type: 'varchar', length: 20, default: 'count' }) unit!: string;
  @Column({ name: 'value_type', type: 'enum', enum: AnalyticsMetricValueType, enumName: 'analytics_metric_value_type_enum', default: AnalyticsMetricValueType.NUMBER }) valueType!: AnalyticsMetricValueType;
  @Column({ type: 'varchar', length: 20, default: 'sum' }) aggregation!: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) dimensions!: unknown[];
  @Column({ name: 'json_schema', type: 'jsonb', default: () => "'{}'::jsonb" }) jsonSchema!: Record<string, unknown>;
  @Column({ type: 'enum', enum: AnalyticsMetricStatus, enumName: 'analytics_metric_status_enum', default: AnalyticsMetricStatus.DRAFT }) status!: AnalyticsMetricStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'activated_at', type: 'timestamptz', nullable: true }) activatedAt!: Date | null;
}
