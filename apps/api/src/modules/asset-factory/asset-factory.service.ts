import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Asset, AssetConfig, AssetPage, AssetPublication, AssetTheme, AuditLog, Domain, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateAssetThemeDto } from './dto/create-asset-theme.dto';
import { CreateAssetPageDto } from './dto/create-asset-page.dto';
import { UpdateAssetFactoryConfigDto } from './dto/update-asset-config.dto';
import { PublishAssetDto } from './dto/publish-asset.dto';

@Injectable()
export class AssetFactoryService {
  constructor(private readonly dataSource: DataSource) {}

  listThemes(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(AssetTheme).find({ order: { createdAt: 'DESC' } }));
  }

  createTheme(workspaceId: string, dto: CreateAssetThemeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.isDefault) {
        await m.getRepository(AssetTheme).update({ workspaceId, assetType: dto.assetType, isDefault: true } as any, { isDefault: false });
      }
      const row = await m.getRepository(AssetTheme).save({
        workspaceId, key: dto.key, name: dto.name, assetType: dto.assetType,
        tokens: dto.tokens ?? {}, blueprint: dto.blueprint ?? {}, isDefault: dto.isDefault ?? false,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_theme.created', resourceType: 'asset_theme', resourceId: row.id, metadata: { key: row.key, assetType: row.assetType } as any });
      return row;
    });
  }

  async getAssetOrThrow(workspaceId: string, assetId: string) {
    const asset = await withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any }));
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  async getConfig(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const [asset, versions] = await Promise.all([
        m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any }),
        m.getRepository(AssetConfig).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 20 }),
      ]);
      return { asset, versions };
    });
  }

  async updateConfig(workspaceId: string, assetId: string, dto: UpdateAssetFactoryConfigDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      if (dto.themeId !== undefined) {
        if (dto.themeId === null) {
          asset.themeId = null;
        } else {
          const theme = await m.getRepository(AssetTheme).findOne({ where: { id: dto.themeId, workspaceId } as any });
          if (!theme) throw new NotFoundException('Theme not found');
          asset.themeId = theme.id;
        }
      }
      if (dto.siteConfig) asset.siteConfig = dto.siteConfig;
      if (dto.seoConfig) asset.seoConfig = dto.seoConfig;
      if (dto.contentPlan) asset.contentPlan = dto.contentPlan;
      await m.getRepository(Asset).save(asset);

      const latest = await m.getRepository(AssetConfig).findOne({ where: { assetId, workspaceId } as any, order: { version: 'DESC' } });
      const version = (latest?.version ?? 0) + 1;
      const cfg = await m.getRepository(AssetConfig).save({ workspaceId, assetId, version, config: dto.config, createdBy: actorId ?? null });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.config_versioned', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, configVersion: version, themeId: (asset.themeId ?? null) as any } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.config_versioned', resourceType: 'asset', resourceId: assetId, metadata: { configVersion: version } as any });
      return { asset, config: cfg };
    });
  }

  listPages(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetPage).find({ where: { assetId, workspaceId } as any, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    });
  }

  createPage(workspaceId: string, assetId: string, dto: CreateAssetPageDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const row = await m.getRepository(AssetPage).save({
        workspaceId, assetId, slug: dto.slug, title: dto.title, pageType: dto.pageType ?? 'page',
        status: dto.status ?? 'draft', seo: dto.seo ?? {}, content: dto.content ?? {}, sortOrder: dto.sortOrder ?? 0,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_page.created', resourceType: 'asset_page', resourceId: row.id, metadata: { assetId, slug: row.slug } as any });
      return row;
    });
  }

  async publish(workspaceId: string, assetId: string, dto: PublishAssetDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const latestConfig = await m.getRepository(AssetConfig).findOne({ where: { assetId, workspaceId } as any, order: { version: 'DESC' } });
      if (!latestConfig) throw new BadRequestException('Asset must have a config version before publish');
      const verifiedDomainCount = await m.getRepository(Domain).count({ where: { assetId, workspaceId, verificationStatus: 'verified' } as any });
      if (verifiedDomainCount === 0) throw new BadRequestException('Asset must have at least one verified domain before publish');
      const pages = await m.getRepository(AssetPage).find({ where: { assetId, workspaceId } as any, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
      const theme = asset.themeId ? await m.getRepository(AssetTheme).findOne({ where: { id: asset.themeId, workspaceId } as any }) : null;

      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      const snapshot = {
        label: dto.label ?? null,
        asset: { id: asset.id, name: asset.name, slug: asset.slug, type: asset.type, primaryLocale: asset.primaryLocale, targetMarkets: asset.targetMarkets, siteConfig: asset.siteConfig, seoConfig: asset.seoConfig, contentPlan: asset.contentPlan },
        theme: theme ? { id: theme.id, key: theme.key, name: theme.name, tokens: theme.tokens, blueprint: theme.blueprint } : null,
        config: { version: latestConfig.version, config: latestConfig.config },
        pages: pages.map((p) => ({ id: p.id, slug: p.slug, title: p.title, pageType: p.pageType, status: p.status, seo: p.seo, content: p.content, sortOrder: p.sortOrder })),
        publishedAt: new Date().toISOString(),
      };
      const pub = await m.getRepository(AssetPublication).save({ workspaceId, assetId, configVersion: latestConfig.version, snapshot, isActive: true, publishedBy: actorId ?? null });
      await m.getRepository(Asset).update({ id: assetId, workspaceId } as any, { status: 'active' as any, publishedAt: new Date() });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.published', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, publicationId: pub.id, configVersion: latestConfig.version } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.published', resourceType: 'asset', resourceId: assetId, metadata: { publicationId: pub.id, configVersion: latestConfig.version } as any });
      return pub;
    });
  }

  async publications(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetPublication).find({ where: { assetId, workspaceId } as any, order: { publishedAt: 'DESC' }, take: 20 });
    });
  }

  async rollback(workspaceId: string, assetId: string, publicationId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const target = await m.getRepository(AssetPublication).findOne({ where: { id: publicationId, assetId, workspaceId } as any });
      if (!target) throw new NotFoundException('Publication not found');
      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      target.isActive = true;
      await m.getRepository(AssetPublication).save(target);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.rollback', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, publicationId, configVersion: target.configVersion } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.rollback', resourceType: 'asset', resourceId: assetId, metadata: { publicationId, configVersion: target.configVersion } as any });
      return target;
    });
  }

  private async requireAsset(m: any, workspaceId: string, assetId: string) {
    const asset = await m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any });
    if (!asset) throw new NotFoundException('Asset not found');
    return asset as Asset;
  }
}
