import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';

@Entity('asset_pages')
@Index('uq_asset_pages_asset_slug', ['workspaceId', 'assetId', 'slug'], { unique: true })
@Index('idx_asset_pages_asset_sort', ['workspaceId', 'assetId', 'sortOrder'])
export class AssetPage extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ type: 'varchar', length: 160 })
  slug!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ name: 'page_type', type: 'varchar', length: 60, default: 'page' })
  pageType!: string;

  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  seo!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  content!: Record<string, unknown>;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;
}
