import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { AssetType } from '../enums/database.enums';

@Entity('asset_themes')
@Index('uq_asset_themes_workspace_key', ['workspaceId', 'key'], { unique: true })
export class AssetTheme extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ name: 'asset_type', type: 'enum', enum: AssetType })
  assetType!: AssetType;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  tokens!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  blueprint!: Record<string, unknown>;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;
}
