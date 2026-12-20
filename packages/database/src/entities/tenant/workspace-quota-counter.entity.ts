import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('workspace_quota_counters')
@Index('uq_workspace_quota_counters_window', ['workspaceId', 'resourceKey', 'windowStart'], { unique: true })
export class WorkspaceQuotaCounter extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'resource_key', type: 'varchar', length: 100 }) resourceKey!: string;
  @Column({ name: 'window_start', type: 'timestamptz' }) windowStart!: Date;
  @Column({ type: 'integer', default: 0 }) used!: number;
  @Column({ name: 'limit_value', type: 'integer' }) limitValue!: number;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
