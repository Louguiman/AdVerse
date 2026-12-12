import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Portfolio, withWorkspaceContext } from '@adverse/database';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';

@Injectable()
export class PortfolioService {
  constructor(private readonly dataSource: DataSource) {}

  async list(workspaceId: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      return manager.getRepository(Portfolio).find({ order: { createdAt: 'DESC' } });
    });
  }

  async create(workspaceId: string, dto: CreatePortfolioDto) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const repo = manager.getRepository(Portfolio);
      const entity = repo.create({ workspaceId, ...dto });
      return repo.save(entity);
    });
  }
}
