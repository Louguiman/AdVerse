import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Asset, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import { CreateAssetDto } from './dto/create-asset.dto';

@Injectable()
export class AssetService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, pagination: ResolvedPagination) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(Asset).findAndCount({
        where: { workspaceId },
        ...findOptionsForPagination(pagination),
      });
    });
  }

  async create(workspaceId: string, dto: CreateAssetDto) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const asset = await manager.getRepository(Asset).save({
        workspaceId,
        portfolioId: dto.portfolioId,
        name: dto.name,
        slug: dto.slug,
        type: dto.type,
        primaryLocale: dto.primaryLocale ?? 'en',
        targetMarkets: dto.targetMarkets ?? [],
      });
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'asset.created',
        aggregateType: 'asset',
        aggregateId: asset.id,
        payload: { assetId: asset.id, portfolioId: dto.portfolioId },
      });
      return asset;
    });
  }
}
