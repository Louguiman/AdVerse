import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  Asset,
  AssetBuild,
  AssetCapability,
  AssetConfig,
  AssetContentItem,
  AssetFactoryStatus,
  AssetMediaAsset,
  AssetPage,
  AssetPublication,
  AssetQualityCheck,
  AssetSeoRecord,
  AssetTemplate,
  AssetTheme,
  AuditLog,
  Deployment,
  DeploymentEnvironment,
  DeploymentStatus,
  Domain,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { CreateAssetThemeDto } from './dto/create-asset-theme.dto';
import { CreateAssetPageDto } from './dto/create-asset-page.dto';
import { UpdateAssetFactoryConfigDto } from './dto/update-asset-config.dto';
import { PublishAssetDto } from './dto/publish-asset.dto';
import { RollbackAssetDto } from './dto/rollback-asset.dto';
import { CreateAssetTemplateDto } from './dto/create-asset-template.dto';
import { SetTemplateCapabilitiesDto } from './dto/set-template-capabilities.dto';
import { ApplyAssetTemplateDto } from './dto/apply-asset-template.dto';
import { CreateAssetContentItemDto } from './dto/create-asset-content-item.dto';
import {
  CreateAssetSeoRecordDto,
  MediaProvider,
  RecordAssetQualityCheckDto,
  RegisterAssetMediaDto,
  UpdateDeploymentHealthDto,
} from './dto/asset-factory-extended.dto';
import { assetStatusForFactoryStatus, assertFactoryTransition, factoryStatusFromAsset } from './asset-factory-states';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'application/pdf',
]);

interface QualityCheckResult {
  checkKey: string;
  category: string;
  status: 'pass' | 'fail';
  severity: 'blocking' | 'warning';
  message: string;
}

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

  listTemplates(workspaceId: string, assetType?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AssetTemplate).find({
        where: assetType ? ({ workspaceId, assetType } as any) : ({ workspaceId } as any),
        order: { createdAt: 'DESC' },
      }),
    );
  }

  createTemplate(workspaceId: string, dto: CreateAssetTemplateDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.isDefault) {
        await m.getRepository(AssetTemplate).update({ workspaceId, assetType: dto.assetType, isDefault: true } as any, { isDefault: false });
      }
      const capabilities = dto.capabilities ?? [];
      const template = await m.getRepository(AssetTemplate).save({
        workspaceId,
        key: dto.key,
        name: dto.name,
        assetType: dto.assetType,
        description: dto.description ?? null,
        capabilities,
        blockSchemas: dto.blockSchemas ?? [],
        isDefault: dto.isDefault ?? false,
      });
      for (const key of capabilities) {
        await m.getRepository(AssetCapability).save({ workspaceId, templateId: template.id, key, enabled: true, config: {} });
      }
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_template.created', resourceType: 'asset_template', resourceId: template.id, metadata: { key: template.key, assetType: template.assetType } as any });
      return template;
    });
  }

  listCapabilities(workspaceId: string, templateId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireTemplate(m, workspaceId, templateId);
      return m.getRepository(AssetCapability).find({ where: { workspaceId, templateId } as any, order: { key: 'ASC' } });
    });
  }

  setCapabilities(workspaceId: string, templateId: string, dto: SetTemplateCapabilitiesDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const template = await this.requireTemplate(m, workspaceId, templateId);
      const repo = m.getRepository(AssetCapability);
      for (const item of dto.capabilities) {
        const existing = await repo.findOne({ where: { workspaceId, templateId, key: item.key } as any });
        const row = existing ?? repo.create({ workspaceId, templateId, key: item.key, enabled: item.enabled, config: item.config ?? {} });
        row.enabled = item.enabled;
        if (item.config !== undefined) row.config = item.config;
        await repo.save(row);
      }
      const allowed = new Set(dto.capabilities.map((item) => item.key));
      const templateCapabilities = new Set<string>(template.capabilities ?? []);
      for (const item of dto.capabilities) templateCapabilities.add(item.key);
      template.capabilities = [...templateCapabilities];
      await m.getRepository(AssetTemplate).save(template);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_template.capabilities_updated', resourceType: 'asset_template', resourceId: templateId, metadata: { templateId, keys: [...allowed] } as any });
      return repo.find({ where: { workspaceId, templateId } as any, order: { key: 'ASC' } });
    });
  }

  applyTemplate(workspaceId: string, assetId: string, dto: ApplyAssetTemplateDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const template = await this.requireTemplate(m, workspaceId, dto.templateId);
      if (template.assetType !== asset.type) {
        throw new BadRequestException(`Template ${template.key} does not support asset type ${asset.type}`);
      }
      asset.templateId = template.id;
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.CONFIGURING);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.template_applied', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, templateId: template.id, templateKey: template.key } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.template_applied', resourceType: 'asset', resourceId: assetId, metadata: { templateId: template.id } as any });
      return { asset, capabilities: await m.getRepository(AssetCapability).find({ where: { workspaceId, templateId: template.id, enabled: true } as any }) };
    });
  }

  async getAssetOrThrow(workspaceId: string, assetId: string) {
    const asset = await withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any }));
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  async getConfig(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const [versions, template, capabilities, media, contentItems, seoRecords, qualityChecks, publications, builds, deployments] = await Promise.all([
        m.getRepository(AssetConfig).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 20 }),
        asset.templateId ? m.getRepository(AssetTemplate).findOne({ where: { id: asset.templateId, workspaceId } as any }) : Promise.resolve(null),
        asset.templateId ? m.getRepository(AssetCapability).find({ where: { templateId: asset.templateId, workspaceId, enabled: true } as any }) : Promise.resolve([]),
        m.getRepository(AssetMediaAsset).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' } }),
        m.getRepository(AssetContentItem).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' } }),
        m.getRepository(AssetSeoRecord).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 50 }),
        m.getRepository(AssetQualityCheck).find({ where: { assetId, workspaceId } as any, order: { checkKey: 'ASC' } }),
        m.getRepository(AssetPublication).find({ where: { assetId, workspaceId } as any, order: { publishedAt: 'DESC' }, take: 20 }),
        m.getRepository(AssetBuild).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 20 }),
        m.getRepository(Deployment).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' }, take: 20 }),
      ]);
      return { asset, versions, template, capabilities, media, contentItems, seoRecords, qualityChecks, publications, builds, deployments };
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
      if (asset.factoryStatus !== AssetFactoryStatus.CONFIGURING) {
        await this.setFactoryStatus(m, asset, AssetFactoryStatus.CONFIGURING);
      } else {
        await m.getRepository(Asset).save(asset);
      }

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
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const row = await m.getRepository(AssetPage).save({
        workspaceId, assetId, slug: dto.slug, title: dto.title, pageType: dto.pageType ?? 'page',
        status: dto.status ?? 'draft', seo: dto.seo ?? {}, content: dto.content ?? {}, sortOrder: dto.sortOrder ?? 0,
      });
      if (asset.factoryStatus === AssetFactoryStatus.PUBLISHED || asset.factoryStatus === AssetFactoryStatus.READY_TO_PUBLISH || asset.factoryStatus === AssetFactoryStatus.QUALITY_CHECKED) {
        await this.setFactoryStatus(m, asset, AssetFactoryStatus.CONFIGURING);
      }
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_page.created', resourceType: 'asset_page', resourceId: row.id, metadata: { assetId, slug: row.slug } as any });
      return row;
    });
  }

  listContentItems(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetContentItem).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' } });
    });
  }

  createContentItem(workspaceId: string, assetId: string, dto: CreateAssetContentItemDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      if (dto.pageId) await this.requirePage(m, workspaceId, assetId, dto.pageId);
      const row = await m.getRepository(AssetContentItem).save({
        workspaceId, assetId, pageId: dto.pageId ?? null, key: dto.key, title: dto.title,
        body: dto.body, status: dto.status ?? 'draft', metadata: dto.metadata ?? {},
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_content_item.created', resourceType: 'asset_content_item', resourceId: row.id, metadata: { assetId, key: row.key } as any });
      return row;
    });
  }

  listMedia(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetMediaAsset).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' } });
    });
  }

  registerMedia(workspaceId: string, assetId: string, dto: RegisterAssetMediaDto, actorId?: string) {
    if (!ALLOWED_MIME_TYPES.has(dto.mimeType)) throw new BadRequestException(`Unsupported mime type ${dto.mimeType}`);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const repo = m.getRepository(AssetMediaAsset);
      const objectKey = dto.objectKey ?? `${workspaceId}/${assetId}/${dto.key}`;
      const cdnUrl = dto.cdnUrl ?? (dto.provider === MediaProvider.SIGNED_URL ? `https://cdn.adverse.local/${objectKey}` : null);
      const existing = await repo.findOne({ where: { workspaceId, assetId, key: dto.key } as any });
      const row = await repo.save({
        ...(existing ?? {}),
        workspaceId, assetId, key: dto.key, provider: dto.provider, objectKey,
        cdnUrl, mimeType: dto.mimeType, byteSize: String(dto.byteSize),
        width: dto.width ?? null, height: dto.height ?? null,
        status: 'pending', metadata: dto.metadata ?? {}, uploadedBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_media.registered', resourceType: 'asset_media_asset', resourceId: row.id, metadata: { assetId, key: row.key, provider: dto.provider } as any });
      return {
        media: row,
        uploadUrl: dto.provider === MediaProvider.SIGNED_URL ? `https://uploads.adverse.local/${objectKey}` : null,
      };
    });
  }

  markMediaReady(workspaceId: string, assetId: string, mediaId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const media = await m.getRepository(AssetMediaAsset).findOne({ where: { id: mediaId, assetId, workspaceId } as any });
      if (!media) throw new NotFoundException('Media asset not found');
      media.status = 'ready';
      const row = await m.getRepository(AssetMediaAsset).save(media);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_media.ready', resourceType: 'asset_media_asset', resourceId: row.id, metadata: { assetId, key: row.key } as any });
      return row;
    });
  }

  listSeoRecords(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetSeoRecord).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 50 });
    });
  }

  createSeoRecord(workspaceId: string, assetId: string, dto: CreateAssetSeoRecordDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      await this.requirePage(m, workspaceId, assetId, dto.pageId);
      const repo = m.getRepository(AssetSeoRecord);
      const latest = await repo.findOne({ where: { assetId, workspaceId, pageId: dto.pageId } as any, order: { version: 'DESC' } });
      const row = await repo.save({
        workspaceId, assetId, pageId: dto.pageId, version: (latest?.version ?? 0) + 1,
        title: dto.title ?? null, description: dto.description ?? null,
        canonicalUrl: dto.canonicalUrl ?? null, robots: dto.robots ?? null,
        structuredData: dto.structuredData ?? {}, createdBy: actorId ?? null,
      });
      if (asset.factoryStatus === AssetFactoryStatus.PUBLISHED || asset.factoryStatus === AssetFactoryStatus.READY_TO_PUBLISH || asset.factoryStatus === AssetFactoryStatus.QUALITY_CHECKED) {
        await this.setFactoryStatus(m, asset, AssetFactoryStatus.CONFIGURING);
      }
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.seo_versioned', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, seoRecordId: row.id, version: row.version } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.seo_versioned', resourceType: 'asset_seo_record', resourceId: row.id, metadata: { assetId, version: row.version } as any });
      return row;
    });
  }

  listQualityChecks(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetQualityCheck).find({ where: { assetId, workspaceId } as any, order: { checkKey: 'ASC' } });
    });
  }

  recordQualityCheck(workspaceId: string, assetId: string, dto: RecordAssetQualityCheckDto, actorId?: string) {
    if (dto.checkKey.startsWith('builtin:')) throw new BadRequestException('builtin: check keys are reserved');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      this.requireActiveFactoryStatus(asset);
      const row = await this.upsertQualityCheck(m, {
        workspaceId, assetId, checkKey: dto.checkKey, category: dto.category,
        status: dto.status, severity: dto.severity, message: dto.message ?? null,
        details: dto.details ?? {}, checkedBy: actorId ?? null,
      });
      const checkResults = await this.runBuiltinChecks(m, workspaceId, assetId);
      const passed = checkResults.every((check) => check.status === 'pass');
      await this.setFactoryStatus(m, asset, passed ? AssetFactoryStatus.QUALITY_CHECKED : AssetFactoryStatus.CONFIGURING);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_quality_check.recorded', resourceType: 'asset_quality_check', resourceId: row.id, metadata: { assetId, checkKey: row.checkKey, status: row.status } as any });
      return { check: row, passed };
    });
  }

  async runQualityChecks(workspaceId: string, assetId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      this.requireActiveFactoryStatus(asset);
      const checks = await this.runBuiltinChecks(m, workspaceId, assetId, actorId);
      const passed = checks.every((check) => check.status === 'pass');
      await this.setFactoryStatus(m, asset, passed ? AssetFactoryStatus.QUALITY_CHECKED : AssetFactoryStatus.CONFIGURING);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.quality_checked', resourceType: 'asset', resourceId: assetId, metadata: { passed, failed: checks.filter((check) => check.status === 'fail').map((check) => check.checkKey) } as any });
      return { passed, checks };
    });
  }

  async markReady(workspaceId: string, assetId: string, actorId?: string) {
    const result = await this.runQualityChecks(workspaceId, assetId, actorId);
    if (!result.passed) throw new BadRequestException('Asset failed quality checks');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.READY_TO_PUBLISH);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.ready_to_publish', aggregateType: 'asset', aggregateId: assetId, payload: { assetId } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.ready_to_publish', resourceType: 'asset', resourceId: assetId, metadata: { assetId } as any });
      return { asset, checks: result.checks };
    });
  }

  async publish(workspaceId: string, assetId: string, dto: PublishAssetDto, actorId?: string) {
    const quality = await this.runQualityChecks(workspaceId, assetId, actorId);
    if (!quality.passed) {
      throw new BadRequestException(`Asset failed quality checks: ${quality.checks.filter((check) => check.status === 'fail').map((check) => check.checkKey).join(', ')}`);
    }
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.READY_TO_PUBLISH);
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.PUBLISHED);
      const [latestConfig, pages, theme, primaryDomain, template, capabilities, media, contentItems, seoRecords] = await Promise.all([
        m.getRepository(AssetConfig).findOne({ where: { assetId, workspaceId } as any, order: { version: 'DESC' } }),
        m.getRepository(AssetPage).find({ where: { assetId, workspaceId } as any, order: { sortOrder: 'ASC', createdAt: 'ASC' } }),
        asset.themeId ? m.getRepository(AssetTheme).findOne({ where: { id: asset.themeId, workspaceId } as any }) : Promise.resolve(null),
        m.getRepository(Domain).findOne({ where: { assetId, workspaceId, isPrimary: true, verificationStatus: 'verified', sslStatus: 'active' } as any }),
        asset.templateId ? m.getRepository(AssetTemplate).findOne({ where: { id: asset.templateId, workspaceId } as any }) : Promise.resolve(null),
        asset.templateId ? m.getRepository(AssetCapability).find({ where: { templateId: asset.templateId, workspaceId, enabled: true } as any }) : Promise.resolve([]),
        m.getRepository(AssetMediaAsset).find({ where: { assetId, workspaceId, status: 'ready' } as any }),
        m.getRepository(AssetContentItem).find({ where: { assetId, workspaceId, status: 'published' } as any }),
        m.getRepository(AssetSeoRecord).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' } }),
      ]);
      if (!latestConfig) throw new BadRequestException('Asset must have a config version before publish');
      if (!primaryDomain) throw new BadRequestException('Asset must have a verified primary domain with active SSL before publish');

      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      const snapshot = {
        label: dto.label ?? null,
        asset: { id: asset.id, name: asset.name, slug: asset.slug, type: asset.type, primaryLocale: asset.primaryLocale, targetMarkets: asset.targetMarkets, siteConfig: asset.siteConfig, seoConfig: asset.seoConfig, contentPlan: asset.contentPlan },
        template: template ? { id: template.id, key: template.key, name: template.name, capabilities: template.capabilities, blockSchemas: template.blockSchemas } : null,
        capabilities: capabilities.map((cap) => ({ key: cap.key, enabled: cap.enabled, config: cap.config })),
        theme: theme ? { id: theme.id, key: theme.key, name: theme.name, tokens: theme.tokens, blueprint: theme.blueprint } : null,
        config: { version: latestConfig.version, config: latestConfig.config },
        pages: pages.map((p) => ({ id: p.id, slug: p.slug, title: p.title, pageType: p.pageType, status: p.status, seo: p.seo, content: p.content, sortOrder: p.sortOrder })),
        media: media.map((item) => ({ key: item.key, provider: item.provider, objectKey: item.objectKey, cdnUrl: item.cdnUrl, mimeType: item.mimeType, byteSize: item.byteSize, width: item.width, height: item.height, metadata: item.metadata })),
        contentItems: contentItems.map((item) => ({ key: item.key, pageId: item.pageId, title: item.title, body: item.body, metadata: item.metadata })),
        seoRecords: seoRecords.map((seo) => ({ pageId: seo.pageId, version: seo.version, title: seo.title, description: seo.description, canonicalUrl: seo.canonicalUrl, robots: seo.robots, structuredData: seo.structuredData })),
        domain: { id: primaryDomain.id, hostname: primaryDomain.hostname },
        qualityChecks: quality.checks,
        publishedAt: new Date().toISOString(),
      };
      const pub = await m.getRepository(AssetPublication).save({ workspaceId, assetId, configVersion: latestConfig.version, snapshot, isActive: true, publishedBy: actorId ?? null });
      const buildCount = await m.getRepository(AssetBuild).count({ where: { assetId, workspaceId } as any });
      const build = await m.getRepository(AssetBuild).save({
        workspaceId, assetId, publicationId: pub.id, version: buildCount + 1,
        status: 'succeeded', artifact: { configVersion: latestConfig.version, pageCount: pages.length, mediaCount: media.length },
        createdBy: actorId ?? null,
      });
      await m.getRepository(Deployment).save({
        workspaceId, assetId, environment: DeploymentEnvironment.PRODUCTION,
        version: `v${latestConfig.version}`, status: DeploymentStatus.SUCCEEDED,
        deploymentUrl: `https://${primaryDomain.hostname}`, deployedAt: new Date(),
        finishedAt: new Date(), healthStatus: 'healthy',
        publicationId: pub.id, domainId: primaryDomain.id, createdBy: actorId ?? null,
      });
      await m.getRepository(Asset).update({ id: assetId, workspaceId } as any, { status: assetStatusForFactoryStatus(AssetFactoryStatus.PUBLISHED), publishedAt: new Date(), factoryStatus: AssetFactoryStatus.PUBLISHED, factoryStatusUpdatedAt: new Date() });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.published', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, publicationId: pub.id, configVersion: latestConfig.version, buildId: build.id } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.published', resourceType: 'asset', resourceId: assetId, metadata: { publicationId: pub.id, configVersion: latestConfig.version, buildId: build.id } as any });
      return pub;
    });
  }

  async pause(workspaceId: string, assetId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.PAUSED);
      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      await m.getRepository(Deployment).save({
        workspaceId, assetId, environment: DeploymentEnvironment.PRODUCTION,
        version: 'paused', status: DeploymentStatus.CANCELLED,
        deploymentUrl: null, deployedAt: null, finishedAt: new Date(),
        healthStatus: 'paused', createdBy: actorId ?? null,
      });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.paused', aggregateType: 'asset', aggregateId: assetId, payload: { assetId } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.paused', resourceType: 'asset', resourceId: assetId, metadata: { assetId } as any });
      return asset;
    });
  }

  async resume(workspaceId: string, assetId: string, actorId?: string) {
    const quality = await this.runQualityChecks(workspaceId, assetId, actorId);
    if (!quality.passed) throw new BadRequestException('Asset failed quality checks');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const pub = await m.getRepository(AssetPublication).findOne({ where: { assetId, workspaceId } as any, order: { publishedAt: 'DESC' } });
      if (!pub) throw new BadRequestException('Asset has no publication to resume');
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.PUBLISHED);
      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      pub.isActive = true;
      await m.getRepository(AssetPublication).save(pub);
      await m.getRepository(Deployment).save({
        workspaceId, assetId, environment: DeploymentEnvironment.PRODUCTION,
        version: `v${pub.configVersion}`, status: DeploymentStatus.SUCCEEDED,
        deploymentUrl: null, deployedAt: new Date(), finishedAt: new Date(),
        healthStatus: 'healthy', publicationId: pub.id, createdBy: actorId ?? null,
      });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.resumed', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, publicationId: pub.id } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.resumed', resourceType: 'asset', resourceId: assetId, metadata: { publicationId: pub.id } as any });
      return pub;
    });
  }

  async archive(workspaceId: string, assetId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.ARCHIVED);
      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.archived', aggregateType: 'asset', aggregateId: assetId, payload: { assetId } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.archived', resourceType: 'asset', resourceId: assetId, metadata: { assetId } as any });
      return asset;
    });
  }

  async publications(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetPublication).find({ where: { assetId, workspaceId } as any, order: { publishedAt: 'DESC' }, take: 20 });
    });
  }

  async builds(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(AssetBuild).find({ where: { assetId, workspaceId } as any, order: { version: 'DESC' }, take: 20 });
    });
  }

  async deployments(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(Deployment).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' }, take: 20 });
    });
  }

  async updateDeploymentHealth(workspaceId: string, assetId: string, deploymentId: string, dto: UpdateDeploymentHealthDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, assetId);
      const deployment = await m.getRepository(Deployment).findOne({ where: { id: deploymentId, assetId, workspaceId } as any });
      if (!deployment) throw new NotFoundException('Deployment not found');
      deployment.healthStatus = dto.healthStatus;
      if (dto.status) {
        deployment.status = dto.status as DeploymentStatus;
        deployment.finishedAt = new Date();
      }
      if (dto.errorMessage !== undefined) deployment.errorMessage = dto.errorMessage;
      const row = await m.getRepository(Deployment).save(deployment);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset_deployment.health_updated', resourceType: 'deployment', resourceId: row.id, metadata: { assetId, healthStatus: row.healthStatus } as any });
      return row;
    });
  }

  async rollback(workspaceId: string, assetId: string, publicationId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, assetId);
      const target = await m.getRepository(AssetPublication).findOne({ where: { id: publicationId, assetId, workspaceId } as any });
      if (!target) throw new NotFoundException('Publication not found');
      await this.setFactoryStatus(m, asset, AssetFactoryStatus.PUBLISHED);
      await m.getRepository(AssetPublication).update({ workspaceId, assetId, isActive: true } as any, { isActive: false });
      target.isActive = true;
      await m.getRepository(AssetPublication).save(target);
      await m.getRepository(Deployment).save({
        workspaceId, assetId, environment: DeploymentEnvironment.PRODUCTION,
        version: `rollback:v${target.configVersion}`, status: DeploymentStatus.SUCCEEDED,
        deploymentUrl: null, deployedAt: new Date(), finishedAt: new Date(),
        healthStatus: 'healthy', publicationId: target.id, createdBy: actorId ?? null,
      });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'asset.rollback', aggregateType: 'asset', aggregateId: assetId, payload: { assetId, publicationId, configVersion: target.configVersion } });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'asset.rollback', resourceType: 'asset', resourceId: assetId, metadata: { publicationId, configVersion: target.configVersion } as any });
      return target;
    });
  }

  private async setFactoryStatus(m: any, asset: Asset, next: AssetFactoryStatus) {
    const current = asset.factoryStatus ?? factoryStatusFromAsset(asset.status);
    assertFactoryTransition(current, next);
    asset.factoryStatus = next;
    asset.status = assetStatusForFactoryStatus(next);
    asset.factoryStatusUpdatedAt = new Date();
    await m.getRepository(Asset).save(asset);
  }

  private requireActiveFactoryStatus(asset: Asset) {
    if (asset.factoryStatus === AssetFactoryStatus.ARCHIVED) {
      throw new BadRequestException('Archived asset cannot be modified');
    }
  }

  private async runBuiltinChecks(m: any, workspaceId: string, assetId: string, actorId?: string): Promise<QualityCheckResult[]> {
    const [config, pages, primaryDomain, seoRecords, checks] = await Promise.all([
      m.getRepository(AssetConfig).findOne({ where: { assetId, workspaceId } as any, order: { version: 'DESC' } }),
      m.getRepository(AssetPage).find({ where: { assetId, workspaceId, status: 'published' } as any }),
      m.getRepository(Domain).findOne({ where: { assetId, workspaceId, isPrimary: true, verificationStatus: 'verified', sslStatus: 'active' } as any }),
      m.getRepository(AssetSeoRecord).find({ where: { assetId, workspaceId } as any, take: 1 }),
      m.getRepository(AssetQualityCheck).find({ where: { assetId, workspaceId } as any }),
    ]);
    const asset = await this.requireAsset(m, workspaceId, assetId);
    const hasSeo = Boolean((asset.seoConfig as Record<string, unknown> | null)?.title) ||
      pages.some((page: AssetPage) => Boolean((page.seo as Record<string, unknown> | null)?.title) || Boolean(page.title)) ||
      seoRecords.some((record: AssetSeoRecord) => Boolean(record.title));
    const blockingManualFailures = checks.filter((check: AssetQualityCheck) => !check.checkKey.startsWith('builtin:') && check.status === 'fail' && check.severity === 'blocking');
    const results: QualityCheckResult[] = [
      { checkKey: 'builtin:config_version', category: 'configuration', status: config ? 'pass' : 'fail', severity: 'blocking', message: config ? `Config version ${config.version}` : 'Config version required' },
      { checkKey: 'builtin:published_pages', category: 'content', status: pages.length > 0 ? 'pass' : 'fail', severity: 'blocking', message: pages.length > 0 ? `${pages.length} published pages` : 'At least one published page required' },
      { checkKey: 'builtin:primary_domain', category: 'domain', status: primaryDomain ? 'pass' : 'fail', severity: 'blocking', message: primaryDomain ? `Verified primary domain ${primaryDomain.hostname}` : 'Verified primary domain with active SSL required' },
      { checkKey: 'builtin:seo_metadata', category: 'seo', status: hasSeo ? 'pass' : 'fail', severity: 'blocking', message: hasSeo ? 'SEO metadata present' : 'SEO title or published page title required' },
      { checkKey: 'builtin:quality_review', category: 'review', status: blockingManualFailures.length === 0 ? 'pass' : 'fail', severity: 'blocking', message: blockingManualFailures.length === 0 ? 'No blocking review failures' : `Blocking checks failed: ${blockingManualFailures.map((check: AssetQualityCheck) => check.checkKey).join(', ')}` },
    ];
    for (const result of results) {
      await this.upsertQualityCheck(m, {
        workspaceId, assetId, checkKey: result.checkKey, category: result.category,
        status: result.status, severity: result.severity, message: result.message,
        details: {}, checkedBy: actorId ?? null,
      });
    }
    return results;
  }

  private async upsertQualityCheck(m: any, input: {
    workspaceId: string;
    assetId: string;
    checkKey: string;
    category: string;
    status: string;
    severity: string;
    message: string | null;
    details: Record<string, unknown>;
    checkedBy: string | null;
  }) {
    const repo = m.getRepository(AssetQualityCheck);
    const existing = await repo.findOne({ where: { workspaceId: input.workspaceId, assetId: input.assetId, checkKey: input.checkKey } as any });
    return repo.save({ ...(existing ?? {}), ...input, checkedAt: new Date() });
  }

  private async requireAsset(m: any, workspaceId: string, assetId: string): Promise<Asset> {
    const asset = await m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any });
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  private async requireTemplate(m: any, workspaceId: string, templateId: string): Promise<AssetTemplate> {
    const template = await m.getRepository(AssetTemplate).findOne({ where: { id: templateId, workspaceId } as any });
    if (!template) throw new NotFoundException('Asset template not found');
    return template;
  }

  private async requirePage(m: any, workspaceId: string, assetId: string, pageId: string): Promise<AssetPage> {
    const page = await m.getRepository(AssetPage).findOne({ where: { id: pageId, assetId, workspaceId } as any });
    if (!page) throw new NotFoundException('Asset page not found');
    return page;
  }
}
