import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('asset_content_items')
@Index('uq_asset_content_items_asset_key', ['workspaceId', 'assetId', 'key'], { unique: true })
@Index('uq_asset_content_items_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_content_items_asset_status', ['workspaceId', 'assetId', 'status'])
export class AssetContentItem extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ name: 'page_id', type: 'uuid', nullable: true })
  pageId!: string | null;

  @Column({ type: 'varchar', length: 120 })
  key!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', default: '' })
  body!: string;

  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;
}
