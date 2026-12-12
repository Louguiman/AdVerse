import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Domain, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateDomainDto } from './dto/create-domain.dto';

@Injectable()
export class DomainService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(Domain).find({ where: { assetId, workspaceId } as any, order: { createdAt: 'DESC' } });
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

  async verify(workspaceId: string, domainId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(Domain);
      const domain = await repo.findOne({ where: { id: domainId, workspaceId } as any });
      if (!domain) throw new NotFoundException('Domain not found');
      domain.verificationStatus = 'verified' as any;
      domain.verifiedAt = new Date();
      domain.sslStatus = 'active' as any;
      await repo.save(domain);
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'domain.verified',
        aggregateType: 'domain',
        aggregateId: domain.id,
        payload: { domainId: domain.id, assetId: domain.assetId, hostname: domain.hostname },
      });
      return domain;
    });
  }
}
