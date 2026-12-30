import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { AuditLog, IntelligenceJob, Opportunity, OutboxEvent, SignalSource, queueForEvent, withWorkspaceContext } from '@adverse/database';
import { getApiEnv } from '../../config/env';
import type { ResolvedPagination } from '../../common/pagination/pagination';
import { CollectSignalsDto } from './dto/collect-signals.dto';
import { EvaluateOpportunityDto } from './dto/evaluate-opportunity.dto';
import { validateSignalSourceConfig } from './source-config';

@Injectable()
export class IntelligenceService {
  constructor(private readonly dataSource: DataSource) {}

  async requestCollection(workspaceId: string, dto: CollectSignalsDto, actorId?: string) {
    if (!workspaceId) throw new BadRequestException('x-workspace-id is required');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      let provider = dto.provider ?? 'mock-search';
      let sourceConfig: Record<string, unknown> = {};
      if (dto.sourceId) {
        const source = await m.getRepository(SignalSource).findOne({ where: { id: dto.sourceId, workspaceId } });
        if (!source) throw new NotFoundException('Signal source not found');
        if (!source.isEnabled) throw new BadRequestException('Signal source is disabled');
        provider = dto.provider ?? source.type ?? provider;
        sourceConfig = (source.config ?? {}) as Record<string, unknown>;
      }
      sourceConfig = validateSignalSourceConfig(provider, sourceConfig);
      if ((provider === 'serpapi-search' || provider === 'google-trends') && !(dto.query ?? '').trim()) {
        throw new BadRequestException(`query is required for ${provider} collection`);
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
      const payload = { workspaceId, opportunityId, modelVersion: dto.modelVersion ?? 'worker-v1', scoringVersion: dto.scoringVersion ?? null, idempotencyKey, requestedAt: new Date().toISOString() };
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

  async getJobProgress(workspaceId: string, id: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const job = await m.getRepository(IntelligenceJob).findOne({ where: { id, workspaceId } as any });
      if (!job) throw new NotFoundException('Intelligence job not found');
      const status = String((job as any).status);
      const attempts = Number((job as any).attempts ?? 0);
      const maxAttempts = Math.max(1, Number((job as any).maxAttempts ?? 3));
      const percent = status === 'succeeded' ? 100
        : status === 'running' ? Math.min(95, Math.max(10, Math.round((attempts / maxAttempts) * 100)))
        : status === 'queued' ? 0 : 100;
      const outbox = await m.query(
        `SELECT id, event_type, attempts, published_at, processed_at, dead_lettered_at, last_error
           FROM outbox_events
          WHERE workspace_id = $1 AND aggregate_type = 'intelligence_job' AND aggregate_id = $2
          ORDER BY created_at ASC`,
        [workspaceId, id],
      );
      const terminal = ['succeeded', 'failed', 'cancelled'].includes(status);
      return {
        jobId: job.id,
        jobType: (job as any).jobType,
        status,
        percent,
        isTerminal: terminal,
        canRetry: ['failed', 'cancelled'].includes(status),
        canCancel: !terminal,
        attempts,
        maxAttempts,
        startedAt: (job as any).startedAt ?? null,
        finishedAt: (job as any).finishedAt ?? null,
        result: (job as any).result ?? null,
        error: (job as any).error ?? null,
        events: outbox.map((e: Record<string, unknown>) => ({
          id: e.id,
          eventType: e.event_type,
          state: e.dead_lettered_at ? 'dead_lettered' : e.processed_at ? 'processed' : e.published_at ? 'published' : 'queued',
          attempts: e.attempts,
          processedAt: e.processed_at,
          deadLetteredAt: e.dead_lettered_at,
          lastError: e.last_error,
        })),
      };
    });
  }

  async retryJob(workspaceId: string, id: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(IntelligenceJob);
      const job = await repo.findOne({ where: { id, workspaceId } as any });
      if (!job) throw new NotFoundException('Intelligence job not found');
      if (['succeeded', 'running'].includes(String((job as any).status))) {
        throw new BadRequestException(`Job cannot be retried from status ${(job as any).status}`);
      }
      const eventType = this.jobTypeToEventType(String((job as any).jobType));
      const payload = { ...(((job as any).payload ?? {}) as Record<string, unknown>), retriedAt: new Date().toISOString(), retriedBy: actorId ?? null, jobId: job.id };
      await repo.update({ id: job.id, workspaceId } as any, { status: 'queued', error: null, finishedAt: null, result: null } as any);
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType, aggregateType: 'intelligence_job', aggregateId: job.id, payload });
      return { accepted: true, jobId: job.id, eventId: evt.id, eventType };
    });
  }

  async cancelJob(workspaceId: string, id: string, actorId?: string) {
    const pending = await withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(IntelligenceJob);
      const job = await repo.findOne({ where: { id, workspaceId } as any });
      if (!job) throw new NotFoundException('Intelligence job not found');
      const status = String((job as any).status);
      if (['succeeded', 'failed', 'cancelled'].includes(status)) {
        return { cancelled: false, jobId: job.id, status, queued: [] as Array<{ eventId: string; eventType: string; published: boolean }> };
      }
      const rows: Array<{ id: string; event_type: string; published_at: Date | null }> = await m.query(
        `SELECT id, event_type, published_at FROM outbox_events
          WHERE workspace_id = $1 AND aggregate_type = 'intelligence_job' AND aggregate_id = $2
            AND processed_at IS NULL AND dead_lettered_at IS NULL`,
        [workspaceId, id],
      );
      await repo.update({ id: job.id, workspaceId } as any, { status: 'cancelled', finishedAt: new Date(), error: `cancelled by ${actorId ?? 'system'}` } as any);
      await m.getRepository(OutboxEvent).update(
        { workspaceId, aggregateType: 'intelligence_job', aggregateId: id, publishedAt: null } as any,
        { processedAt: new Date() } as any,
      );
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'intelligence.job_cancelled',
        resourceType: 'intelligence_job', resourceId: id,
        metadata: { from: status, to: 'cancelled', pendingOutboxEvents: rows.length },
      } as any);
      return {
        cancelled: true, jobId: job.id, status: 'cancelled',
        queued: rows.map((r) => ({ eventId: r.id, eventType: r.event_type, published: r.published_at !== null })),
      };
    });
    if (!pending.cancelled) return { cancelled: false, jobId: pending.jobId, status: pending.status };
    const published = pending.queued.filter((r) => r.published);
    const removedQueueJobs = await this.removeQueuedJobs(published);
    return { cancelled: true, jobId: pending.jobId, status: 'cancelled', removedQueueJobs };
  }

  private async removeQueuedJobs(events: Array<{ eventId: string; eventType: string }>): Promise<number> {
    if (events.length === 0) return 0;
    const redisUrl = getApiEnv().redisUrl;
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: 1 });
    const queues = new Map<string, Queue>();
    try {
      let removed = 0;
      for (const event of events) {
        const name = queueForEvent(event.eventType);
        if (!queues.has(name)) queues.set(name, new Queue(name, { connection }));
        const queue = queues.get(name)!;
        const bullJob = await queue.getJob(event.eventId);
        if (!bullJob) continue;
        try {
          await bullJob.remove();
          removed += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (!/locked|active/i.test(message)) throw err;
        }
      }
      return removed;
    } finally {
      await Promise.all([...queues.values()].map((q) => q.close()));
      await connection.quit().catch(() => undefined);
    }
  }

  private jobTypeToEventType(jobType: string): string {
    const map: Record<string, string> = {
      'signal.collect': 'signal.collect_requested',
      'opportunity.evaluate': 'opportunity.evaluate_requested',
      'keyword.enrich': 'keyword.enrich_requested',
      'competitor.analyze': 'competitor.analyze_requested',
      'market.estimate': 'market.estimate_requested',
    };
    const value = map[jobType];
    if (!value) throw new BadRequestException(`Unsupported job type for retry: ${jobType}`);
    return value;
  }

  async listDeadLetters(workspaceId: string, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const total = Number((await m.query(
        'SELECT COUNT(*)::text AS total FROM outbox_events WHERE workspace_id = $1 AND dead_lettered_at IS NOT NULL',
        [workspaceId],
      ))[0].total);
      const rows = await m.query(
        `SELECT id, event_type, aggregate_type, aggregate_id, attempts, last_error, dead_letter_reason, dead_lettered_at, created_at
           FROM outbox_events
          WHERE workspace_id = $1 AND dead_lettered_at IS NOT NULL
          ORDER BY ${pagination.sort} ${pagination.order}
          LIMIT $2 OFFSET $3`,
        [workspaceId, pagination.limit, pagination.offset],
      );
      return [rows, total] as const;
    });
  }

  async replayDeadLetters(workspaceId: string, dto: { eventType?: string; limit?: number }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const limit = Math.min(Math.max(dto.limit ?? 100, 1), 500);
      const params: any[] = [workspaceId, limit];
      let eventTypeFilter = '';
      if (dto.eventType) {
        params.push(dto.eventType);
        eventTypeFilter = `AND event_type = $${params.length}`;
      }
      const result = await m.query(
        `UPDATE outbox_events
            SET dead_lettered_at = NULL,
                dead_letter_reason = NULL,
                last_error = NULL,
                published_at = NULL
          WHERE workspace_id = $1
            AND dead_lettered_at IS NOT NULL
            ${eventTypeFilter}
            AND id IN (
              SELECT id FROM outbox_events
              WHERE workspace_id = $1 AND dead_lettered_at IS NOT NULL ${eventTypeFilter}
              ORDER BY created_at ASC
              LIMIT $2
            )
          RETURNING id`,
        params,
      );
      const rows = Array.isArray(result) ? (Array.isArray(result[0]) ? result[0] : result) : [];
      const count = Array.isArray(rows) ? rows.length : 0;
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'outbox.dead_letters_replayed', resourceType: 'outbox_event', resourceId: null, metadata: { count, eventType: dto.eventType ?? null, limit } as any } as any);
      return { replayed: count, eventType: dto.eventType ?? null, limit };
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
      const opp = await m.getRepository(Opportunity).findOne({ where: { id: opportunityId, workspaceId } as any });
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
