import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Topic, withWorkspaceContext } from '@adverse/database';
import { CreateTopicDto } from './dto/create-topic.dto';

@Injectable()
export class TopicService {
  constructor(private readonly dataSource: DataSource) {}
  list(workspaceId: string) { return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Topic).find({ order: { createdAt: 'DESC' } })); }
  create(workspaceId: string, dto: CreateTopicDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Topic).save({ workspaceId, parentId: dto.parentId ?? null, name: dto.name, slug: dto.slug, taxonomy: dto.taxonomy ?? null }));
  }
}
