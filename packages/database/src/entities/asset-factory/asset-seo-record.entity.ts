import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('asset_seo_records')
@Index('uq_asset_seo_records_version', ['workspaceId', 'assetId', 'pageId', 'version'], { unique: true })
@Index('uq_asset_seo_records_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_seo_records_asset_page', ['workspaceId', 'assetId', 'pageId', 'version'])
export class AssetSeoRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ name: 'page_id', type: 'uuid' })
  pageId!: string;

  @Column({ type: 'integer' })
  version!: number;

  @Column({ type: 'varchar', length: 200, nullable: true })
  title!: string | null;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'canonical_url', type: 'text', nullable: true })
  canonicalUrl!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  robots!: string | null;

  @Column({ name: 'structured_data', type: 'jsonb', default: () => "'{}'::jsonb" })
  structuredData!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
