import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AssetType } from '../../enums/database.enums';

@Entity('asset_templates')
@Index('uq_asset_templates_workspace_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_asset_templates_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_templates_workspace_type', ['workspaceId', 'assetType'])
export class AssetTemplate extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ name: 'asset_type', type: 'enum', enum: AssetType })
  assetType!: AssetType;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  capabilities!: string[];

  @Column({ name: 'block_schemas', type: 'jsonb', default: () => "'[]'::jsonb" })
  blockSchemas!: Record<string, unknown>[];

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;
}
