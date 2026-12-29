import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('provider_quota_configs')
@Index('uq_provider_quota_config_provider', ['workspaceId', 'providerId'], { unique: true })
@Index('uq_provider_quota_config_active', ['workspaceId', 'providerId'], { unique: true, where: 'is_active = true' })
@Index('idx_provider_quota_configs_workspace', ['workspaceId', 'providerId'])
export class ProviderQuotaConfig extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 60 })
  providerId!: string;

  @Column({ type: 'integer' })
  maxRequests!: number;

  @Column({ name: 'max_cost', type: 'numeric', precision: 12, scale: 4, default: 0 })
  maxCost!: string;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive!: boolean;
}
