import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Keyword, KeywordMetric, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import { CreateKeywordDto } from './dto/create-keyword.dto';
import { CreateKeywordMetricDto } from './dto/create-keyword-metric.dto';
import { ImportKeywordsDto } from './dto/import-keywords.dto';

@Injectable()
export class KeywordService {
  constructor(private readonly dataSource: DataSource) {}
  list(workspaceId: string, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Keyword).findAndCount({
      where: { workspaceId },
      ...findOptionsForPagination(pagination),
    }));
  }
  create(workspaceId: string, dto: CreateKeywordDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(Keyword).save({ workspaceId, topicId: dto.topicId ?? null, term: dto.term, language: dto.language ?? 'en', country: dto.country ?? 'US', intent: dto.intent ?? null }));
  }

  async import(workspaceId: string, dto: ImportKeywordsDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      let created = 0;
      let deduped = 0;
      const ids: string[] = [];
      for (const item of dto.items) {
        const term = item.term.trim();
        if (!term) continue;
        const language = item.language ?? 'en';
        const country = item.country ?? 'US';
        const existing = await m.getRepository(Keyword).findOne({ where: { workspaceId, term, language, country } as any });
        if (existing) { deduped++; ids.push(existing.id); continue; }
        const row = await m.getRepository(Keyword).save({ workspaceId, topicId: item.topicId ?? null, term, language, country, intent: item.intent ?? null });
        created++; ids.push(row.id);
      }
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'keyword.imported', aggregateType: 'keyword', aggregateId: ids[0] ?? workspaceId, payload: { requested: dto.items.length, created, deduped } });
      return { requested: dto.items.length, created, deduped, ids };
    });
  }
  async metrics(workspaceId: string, keywordId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const k = await m.getRepository(Keyword).findOne({ where: { id: keywordId, workspaceId } });
      if (!k) throw new NotFoundException('Keyword not found');
      return m.getRepository(KeywordMetric).find({ where: { keywordId, workspaceId }, order: { observedOn: 'DESC' } });
    });
  }
  async addMetric(workspaceId: string, keywordId: string, dto: CreateKeywordMetricDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const k = await m.getRepository(Keyword).findOne({ where: { id: keywordId, workspaceId } });
      if (!k) throw new NotFoundException('Keyword not found');
      return m.getRepository(KeywordMetric).save({ workspaceId, keywordId, source: dto.source, observedOn: dto.observedOn, searchVolume: dto.searchVolume ?? null, difficulty: dto.difficulty == null ? null : dto.difficulty.toFixed(2), cpc: dto.cpc == null ? null : dto.cpc.toFixed(4), currency: dto.currency ?? null, metadata: dto.metadata ?? {} });
    });
  }
}
