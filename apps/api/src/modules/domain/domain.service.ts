import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Domain, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateDomainDto } from './dto/create-domain.dto';

@Injectable()
export class DomainService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(Domain).find({ where: { assetId }, order: { createdAt: 'DESC' } });
    });
  }

  async create(workspaceId: string, assetId: string, dto: CreateDomainDto) {
    const hostname = dto.hostname.trim().toLowerCase().replace(/\.$/, '');
    if (!hostname) throw new BadRequestException('hostname is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const repo = manager.getRepository(Domain);
      if (dto.isPrimary) {
        await repo.update({ workspaceId, assetId, isPrimary: true }, { isPrimary: false });
      }
      const domain = await repo.save(repo.create({
        workspaceId,
        assetId,
        hostname,
        domainType: dto.domainType,
        isPrimary: dto.isPrimary ?? false,
      }));
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'domain.attached',
        aggregateType: 'domain',
        aggregateId: domain.id,
        payload: { domainId: domain.id, assetId, hostname },
      });
      return domain;
    });
  }
}
