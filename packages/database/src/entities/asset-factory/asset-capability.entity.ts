import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('asset_capabilities')
@Index('uq_asset_capabilities_template_key', ['workspaceId', 'templateId', 'key'], { unique: true })
@Index('uq_asset_capabilities_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_capabilities_template', ['workspaceId', 'templateId'])
export class AssetCapability extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'template_id', type: 'uuid' })
  templateId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;
}
