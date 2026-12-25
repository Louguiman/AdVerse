import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Keyword, KeywordCluster, KeywordClusterItem, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateKeywordClusterDto } from './dto/create-keyword-cluster.dto';

@Injectable()
export class KeywordClusterService {
  constructor(private readonly dataSource: DataSource) {}
  list(workspaceId: string) { return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(KeywordCluster).find({ order: { createdAt: 'DESC' } })); }
  create(workspaceId: string, dto: CreateKeywordClusterDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(KeywordCluster).save({ workspaceId, topicId: dto.topicId ?? null, name: dto.name, slug: dto.slug, intent: dto.intent ?? null, language: dto.language ?? 'en' }));
  }
  async addItem(workspaceId: string, clusterId: string, keywordId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const cluster = await m.getRepository(KeywordCluster).findOne({ where: { id: clusterId, workspaceId } });
      if (!cluster) throw new NotFoundException('Cluster not found');
      const kw = await m.getRepository(Keyword).findOne({ where: { id: keywordId, workspaceId } });
      if (!kw) throw new NotFoundException('Keyword not found');
      const existing = await m.getRepository(KeywordClusterItem).findOne({ where: { workspaceId, clusterId, keywordId } as any });
      if (existing) return existing;
      return m.getRepository(KeywordClusterItem).save({ workspaceId, clusterId, keywordId });
    });
  }
  async items(workspaceId: string, clusterId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const cluster = await m.getRepository(KeywordCluster).findOne({ where: { id: clusterId, workspaceId } });
      if (!cluster) throw new NotFoundException('Cluster not found');
      return m.getRepository(KeywordClusterItem).find({ where: { clusterId, workspaceId }, order: { createdAt: 'DESC' } });
    });
  }

  async recalculate(workspaceId: string, clusterId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const cluster = await m.getRepository(KeywordCluster).findOne({ where: { id: clusterId, workspaceId } });
      if (!cluster) throw new NotFoundException('Cluster not found');
      const rows = await m.query(
        `SELECT count(DISTINCT kci.keyword_id)::int as keyword_count,
                coalesce(sum(km.search_volume),0)::int as total_volume,
                avg(km.difficulty)::numeric(8,2) as avg_difficulty,
                avg(km.cpc)::numeric(12,4) as avg_cpc
         FROM keyword_cluster_items kci
         LEFT JOIN LATERAL (
           SELECT search_volume, difficulty, cpc FROM keyword_metrics km
           WHERE km.workspace_id = kci.workspace_id AND km.keyword_id = kci.keyword_id
           ORDER BY observed_on DESC, created_at DESC LIMIT 1
         ) km ON true
         WHERE kci.workspace_id=$1 AND kci.cluster_id=$2`,
        [workspaceId, clusterId],
      );
      const stats = rows[0] ?? { keyword_count: 0, total_volume: 0, avg_difficulty: null, avg_cpc: null };
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'keyword_cluster.recalculated', aggregateType: 'keyword_cluster', aggregateId: clusterId, payload: stats });
      return { clusterId, ...stats };
    });
  }
}
