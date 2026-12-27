import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from './base.entity';
import { AssetFactoryStatus, AssetStatus, AssetType } from '../enums/database.enums';

@Entity('assets')
@Index('uq_asset_workspace_id', ['workspaceId', 'id'], { unique: true })
@Index('uq_asset_portfolio_slug', ['workspaceId', 'portfolioId', 'slug'], { unique: true })
@Index('idx_assets_workspace_status', ['workspaceId', 'status'])
@Index('idx_assets_workspace_factory_status', ['workspaceId', 'factoryStatus'])
export class Asset extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'portfolio_id', type: 'uuid' })
  portfolioId!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'varchar', length: 140 })
  slug!: string;

  @Column({ type: 'enum', enum: AssetType })
  type!: AssetType;

  @Column({ type: 'enum', enum: AssetStatus, default: AssetStatus.DRAFT })
  status!: AssetStatus;

  @Column({ name: 'primary_locale', type: 'varchar', length: 12, default: 'en' })
  primaryLocale!: string;

  @Column({ name: 'target_markets', type: 'jsonb', default: () => "'[]'::jsonb" })
  targetMarkets!: string[];

  @Column({ name: 'opportunity_id', type: 'uuid', nullable: true })
  opportunityId!: string | null;

  @Column({ name: 'theme_id', type: 'uuid', nullable: true })
  themeId!: string | null;

  @Column({ name: 'site_config', type: 'jsonb', default: () => "'{}'::jsonb" })
  siteConfig!: Record<string, unknown>;

  @Column({ name: 'seo_config', type: 'jsonb', default: () => "'{}'::jsonb" })
  seoConfig!: Record<string, unknown>;

  @Column({ name: 'content_plan', type: 'jsonb', default: () => "'{}'::jsonb" })
  contentPlan!: Record<string, unknown>;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;

  @Column({ name: 'template_id', type: 'uuid', nullable: true })
  templateId!: string | null;

  @Column({ name: 'factory_status', type: 'varchar', length: 40, default: AssetFactoryStatus.DRAFT })
  factoryStatus!: AssetFactoryStatus;

  @Column({ name: 'factory_status_updated_at', type: 'timestamptz', nullable: true })
  factoryStatusUpdatedAt!: Date | null;
}
