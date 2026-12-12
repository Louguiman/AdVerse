import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IntelligenceJob, Opportunity, OutboxEvent, SignalSource, withWorkspaceContext } from '@adverse/database';
import { CollectSignalsDto } from './dto/collect-signals.dto';
import { EvaluateOpportunityDto } from './dto/evaluate-opportunity.dto';

@Injectable()
export class IntelligenceService {
  constructor(private readonly dataSource: DataSource) {}

  async requestCollection(workspaceId: string, dto: CollectSignalsDto, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      let provider = dto.provider ?? 'mock-search';
      let sourceConfig: Record<string, unknown> = {};
      if (dto.sourceId) {
        const source = await m.getRepository(SignalSource).findOne({ where: { id: dto.sourceId } });
        if (!source) throw new NotFoundException('Signal source not found');
        if (!source.isEnabled) throw new BadRequestException('Signal source is disabled');
        provider = dto.provider ?? source.type ?? provider;
        sourceConfig = (source.config ?? {}) as Record<string, unknown>;
      }
      const limit = Math.min(Math.max(dto.limit ?? 5, 1), 25);
      const idempotencyKey = dto.idempotencyKey ?? `collect:${dto.sourceId ?? 'adhoc'}:${provider}:${dto.query ?? ''}:${dto.marketCode ?? ''}:${dto.locale ?? ''}:${new Date().toISOString().slice(0, 13)}`;
      const existing = await m.getRepository(IntelligenceJob).findOne({ where: { workspaceId, jobType: 'signal.collect', idempotencyKey } as any });
      if (existing) return { accepted: true, deduped: true, jobId: existing.id, eventId: null, status: existing.status };
      const payload = { workspaceId, sourceId: dto.sourceId ?? null, provider, sourceConfig, query: dto.query ?? null, marketCode: dto.marketCode ?? null, locale: dto.locale ?? null, limit, idempotencyKey, requestedAt: new Date().toISOString() };
      const job = await m.getRepository(IntelligenceJob).save({ workspaceId, jobType: 'signal.collect', status: 'queued', idempotencyKey, sourceId: dto.sourceId ?? null, opportunityId: null, requestedBy: actorId ?? null, payload, maxAttempts: 3 });
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'signal.collect_requested', aggregateType: 'intelligence_job', aggregateId: job.id, payload: { ...payload, jobId: job.id } });
      return { accepted: true, jobId: job.id, eventId: evt.id, payload };
    });
  }

  async requestEvaluation(workspaceId: string, opportunityId: string, dto: EvaluateOpportunityDto & { idempotencyKey?: string }, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const idempotencyKey = dto.idempotencyKey ?? `evaluate:${opportunityId}:${new Date().toISOString().slice(0, 13)}`;
      const existing = await m.getRepository(IntelligenceJob).findOne({ where: { workspaceId, jobType: 'opportunity.evaluate', idempotencyKey } as any });
      if (existing) return { accepted: true, deduped: true, jobId: existing.id, eventId: null, status: existing.status };
      const payload = { workspaceId, opportunityId, modelVersion: dto.modelVersion ?? 'worker-v1', idempotencyKey, requestedAt: new Date().toISOString() };
      const job = await m.getRepository(IntelligenceJob).save({ workspaceId, jobType: 'opportunity.evaluate', status: 'queued', idempotencyKey, sourceId: null, opportunityId, requestedBy: actorId ?? null, payload, maxAttempts: 3 });
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'opportunity.evaluate_requested', aggregateType: 'intelligence_job', aggregateId: job.id, payload: { ...payload, jobId: job.id } });
      return { accepted: true, jobId: job.id, eventId: evt.id, payload };
    });
  }

  async listJobs(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(IntelligenceJob).find({ order: { createdAt: 'DESC' }, take: 100 }));
  }

  async getJob(workspaceId: string, id: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const job = await m.getRepository(IntelligenceJob).findOne({ where: { id } as any });
      if (!job) throw new NotFoundException('Intelligence job not found');
      return job;
    });
  }

  async requestKeywordEnrichment(workspaceId: string, keywordId: string, actorId?: string) {
    return this.requestGenericJob(workspaceId, { jobType: 'keyword.enrich', eventType: 'keyword.enrich_requested', aggregateType: 'keyword', aggregateId: keywordId, payload: { workspaceId, keywordId }, idempotencyKey: `enrich:${keywordId}:${new Date().toISOString().slice(0,13)}` }, actorId);
  }
  async requestCompetitorAnalysis(workspaceId: string, opportunityId: string, actorId?: string) {
    return this.requestGenericJob(workspaceId, { jobType: 'competitor.analyze', eventType: 'competitor.analyze_requested', aggregateType: 'opportunity', aggregateId: opportunityId, opportunityId, payload: { workspaceId, opportunityId }, idempotencyKey: `competitor:${opportunityId}:${new Date().toISOString().slice(0,13)}` }, actorId);
  }
  async requestMarketEstimation(workspaceId: string, opportunityId: string, actorId?: string) {
    return this.requestGenericJob(workspaceId, { jobType: 'market.estimate', eventType: 'market.estimate_requested', aggregateType: 'opportunity', aggregateId: opportunityId, opportunityId, payload: { workspaceId, opportunityId }, idempotencyKey: `estimate:${opportunityId}:${new Date().toISOString().slice(0,13)}` }, actorId);
  }

  async requestOpportunityEnrichment(workspaceId: string, opportunityId: string, dto: { idempotencyKey?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const opp = await m.getRepository(Opportunity).findOne({ where: { id: opportunityId } as any });
      if (!opp) throw new NotFoundException('Opportunity not found');
      const base = dto.idempotencyKey ? `${dto.idempotencyKey}` : new Date().toISOString().slice(0, 13);
      const competitor = await this.requestGenericJob(workspaceId, { jobType: 'competitor.analyze', eventType: 'competitor.analyze_requested', aggregateType: 'opportunity', aggregateId: opportunityId, opportunityId, payload: { workspaceId, opportunityId, source: 'enrich' }, idempotencyKey: `enrich-competitor:${opportunityId}:${base}` }, actorId);
      const market = await this.requestGenericJob(workspaceId, { jobType: 'market.estimate', eventType: 'market.estimate_requested', aggregateType: 'opportunity', aggregateId: opportunityId, opportunityId, payload: { workspaceId, opportunityId, source: 'enrich' }, idempotencyKey: `enrich-market:${opportunityId}:${base}` }, actorId);
      const evaluate = await this.requestEvaluation(workspaceId, opportunityId, { modelVersion: 'worker-v1', idempotencyKey: `enrich-evaluate:${opportunityId}:${base}` } as any, actorId);
      return { accepted: true, opportunityId, jobs: { competitor, market, evaluate } };
    });
  }

  private async requestGenericJob(workspaceId: string, input: { jobType: string; eventType: string; aggregateType: string; aggregateId: string; opportunityId?: string; sourceId?: string; payload: Record<string, unknown>; idempotencyKey: string }, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const existing = await m.getRepository(IntelligenceJob).findOne({ where: { workspaceId, jobType: input.jobType, idempotencyKey: input.idempotencyKey } as any });
      if (existing) return { accepted: true, deduped: true, jobId: existing.id, eventId: null, status: existing.status };
      const payload = { ...input.payload, idempotencyKey: input.idempotencyKey, requestedAt: new Date().toISOString() };
      const job = await m.getRepository(IntelligenceJob).save({ workspaceId, jobType: input.jobType, status: 'queued', idempotencyKey: input.idempotencyKey, sourceId: input.sourceId ?? null, opportunityId: input.opportunityId ?? null, requestedBy: actorId ?? null, payload, maxAttempts: 3 });
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: input.eventType, aggregateType: 'intelligence_job', aggregateId: job.id, payload: { ...payload, jobId: job.id } });
      return { accepted: true, jobId: job.id, eventId: evt.id, payload };
    });
  }
}
