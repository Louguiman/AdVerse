import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditLog, ProviderQuotaConfig, withWorkspaceContext } from '@adverse/database';
import { CreateProviderQuotaConfigDto } from './dto/create-provider-quota-config.dto';

export const DEFAULT_PROVIDER_QUOTA = { maxRequests: 30, maxCost: 0 } as const;

function defaultQuota(): { maxRequests: number; maxCost: number } {
  return { maxRequests: DEFAULT_PROVIDER_QUOTA.maxRequests, maxCost: DEFAULT_PROVIDER_QUOTA.maxCost };
}

@Injectable()
export class ProviderQuotaConfigService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, providerId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const repo = manager.getRepository(ProviderQuotaConfig);
      return repo.find({ where: providerId ? { workspaceId, providerId } : { workspaceId }, order: { createdAt: 'DESC' } });
    });
  }

  async create(workspaceId: string, dto: CreateProviderQuotaConfigDto, actorId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`provider-quota-config:${workspaceId}:${dto.providerId}`]);
      const repo = manager.getRepository(ProviderQuotaConfig);
      const base = await this.loadBaseQuotaConfig(manager, workspaceId, dto.providerId);
      const maxRequests = dto.maxRequests ?? base.maxRequests;
      const maxCost = dto.maxCost ?? base.maxCost;
      if (!(maxRequests > 0)) throw new ConflictException('maxRequests must be greater than 0');
      if (!(maxCost >= 0)) throw new ConflictException('maxCost must be greater than or equal to 0');
      const existing = await repo.findOne({ where: { workspaceId, providerId: dto.providerId } });
      if (existing) throw new ConflictException(`Provider quota config already exists and is immutable`);
      const isActive = dto.isActive ?? true;
      if (isActive) {
        await repo.update({ workspaceId, providerId: dto.providerId, isActive: true }, { isActive: false });
      }
      const row = await repo.save(repo.create({
        workspaceId,
        providerId: dto.providerId,
        maxRequests,
        maxCost: maxCost.toFixed(4),
        isActive,
      }));
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId,
        action: 'provider.quota_config_created',
        resourceType: 'provider_quota_config',
        resourceId: row.id,
        metadata: {
          providerId: row.providerId,
          maxRequests: row.maxRequests,
          maxCost: row.maxCost,
          isActive: row.isActive,
        } as any,
      });
      return row;
    });
  }

  async activate(workspaceId: string, id: string, actorId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(ProviderQuotaConfig);
      const found = await repo.findOne({ where: { id, workspaceId } });
      if (!found) throw new NotFoundException('Provider quota config not found');
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`provider-quota-config:${workspaceId}:${found.providerId}`]);
      const row = await repo.findOne({ where: { id, workspaceId } });
      if (!row) throw new NotFoundException('Provider quota config not found');
      if (!row.isActive) {
        await repo.update({ workspaceId, providerId: row.providerId, isActive: true }, { isActive: false });
        await repo.update({ id: row.id, workspaceId }, { isActive: true });
      }
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId,
        action: 'provider.quota_config_activated',
        resourceType: 'provider_quota_config',
        resourceId: row.id,
        metadata: { providerId: row.providerId, maxRequests: row.maxRequests, maxCost: row.maxCost, isActive: row.isActive } as any,
      });
      return { ...row, isActive: true };
    });
  }

  private async loadBaseQuotaConfig(manager: EntityManager, workspaceId: string, providerId: string) {
    const repo = manager.getRepository(ProviderQuotaConfig);
    const active = await repo.findOne({ where: { workspaceId, providerId, isActive: true } });
    if (active) return { maxRequests: active.maxRequests, maxCost: Number(active.maxCost) };
    return defaultQuota();
  }
}
