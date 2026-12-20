import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  Asset,
  AuditLog,
  AnalyticsExperiment,
  AnalyticsExperimentEvent,
  AnalyticsExperimentVariant,
  AnalyticsInsight,
  AnalyticsInsightKind,
  AnalyticsRecommendation,
  AnalyticsRecommendationApproval,
  AnalyticsRecommendationExecution,
  RecommendationApprovalDecision,
  RecommendationExecutionStatus,
  RecommendationStatus,
  ExperimentEventType,
  ExperimentStatus,
  OutboxEvent,
  RecommendationActionType,
  withWorkspaceContext,
} from '@adverse/database';
import { CreateExperimentDto } from './dto/create-experiment.dto';
import { CreateExperimentEventDto } from './dto/create-experiment-event.dto';
import { ProposeRecommendationDto } from './dto/propose-recommendation.dto';
import { DecideRecommendationDto } from './dto/decide-recommendation.dto';
import { ExecuteRecommendationDto } from './dto/execute-recommendation.dto';
import { ListExperimentsQueryDto } from './dto/list-experiments-query.dto';
import { ListRecommendationsQueryDto } from './dto/list-recommendations-query.dto';
import { RecordRecommendationOutcomeDto } from './dto/record-recommendation-outcome.dto';
import { UpdateExperimentStatusDto } from './dto/update-experiment-status.dto';

@Injectable()
export class AnalyticsExperimentationService {
  constructor(private readonly dataSource: DataSource) {}

  private async audit(manager: EntityManager, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any } as any);
  }

  private async emit(manager: EntityManager, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await manager.getRepository(OutboxEvent).insert({ workspaceId, eventType, aggregateType, aggregateId, payload: payload as any } as any);
  }

  createExperiment(workspaceId: string, dto: CreateExperimentDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.variants.length < 2) throw new BadRequestException('An experiment requires at least two variants');
      if (!dto.variants.some((variant) => variant.isControl)) throw new BadRequestException('An experiment requires a control variant');
      const experiment = await m.getRepository(AnalyticsExperiment).save({
        workspaceId, key: dto.key, name: dto.name, hypothesis: dto.hypothesis,
        primaryMetric: dto.primaryMetric, guardrails: dto.guardrails ?? [],
        sampleSize: dto.sampleSize ?? 100, trafficSplit: String(dto.trafficSplit ?? 0.5),
        status: ExperimentStatus.DRAFT, startedAt: null, endedAt: null,
        createdBy: actorId ?? null, metadata: dto.metadata ?? {},
      });
      await m.getRepository(AnalyticsExperimentVariant).save(dto.variants.map((variant) => ({
        workspaceId, experimentId: experiment.id, key: variant.key, name: variant.name,
        isControl: variant.isControl, allocation: String(variant.allocation),
        status: ExperimentStatus.DRAFT, config: variant.config ?? {},
      })));
      await this.audit(m, workspaceId, actorId, 'analytics.experiment_created', 'analytics_experiment', experiment.id, { key: experiment.key });
      await this.emit(m, workspaceId, 'analytics.experiment_created', 'analytics_experiment', experiment.id, { workspaceId, experimentId: experiment.id, key: experiment.key });
      return experiment;
    });
  }

  listExperiments(workspaceId: string, query: ListExperimentsQueryDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsExperiment).find({
        where: { workspaceId, ...(query.status ? { status: query.status } : {}) } as any,
        order: { createdAt: 'DESC' },
      }),
    );
  }

  getExperiment(workspaceId: string, experimentId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const experiment = await m.getRepository(AnalyticsExperiment).findOne({ where: { id: experimentId, workspaceId } as any });
      if (!experiment) throw new NotFoundException('Experiment not found');
      const variants = await m.getRepository(AnalyticsExperimentVariant).find({ where: { workspaceId, experimentId } as any, order: { isControl: 'DESC' } });
      return { ...experiment, variants };
    });
  }

  setExperimentStatus(workspaceId: string, experimentId: string, dto: UpdateExperimentStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const experiment = await m.getRepository(AnalyticsExperiment).findOne({ where: { id: experimentId, workspaceId } as any });
      if (!experiment) throw new NotFoundException('Experiment not found');
      experiment.status = dto.status;
      if (dto.status === ExperimentStatus.RUNNING && !experiment.startedAt) experiment.startedAt = new Date();
      if (dto.status === ExperimentStatus.COMPLETED || dto.status === ExperimentStatus.CANCELLED) experiment.endedAt = new Date();
      const saved = await m.getRepository(AnalyticsExperiment).save(experiment);
      await m.getRepository(AnalyticsExperimentVariant).update({ workspaceId, experimentId } as any, { status: dto.status });
      await this.audit(m, workspaceId, actorId, 'analytics.experiment_status_changed', 'analytics_experiment', saved.id, { status: saved.status });
      await this.emit(m, workspaceId, 'analytics.experiment_status_changed', 'analytics_experiment', saved.id, { workspaceId, experimentId: saved.id, status: saved.status });
      return saved;
    });
  }

  recordExperimentEvent(workspaceId: string, experimentId: string, dto: CreateExperimentEventDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const experiment = await m.getRepository(AnalyticsExperiment).findOne({ where: { id: experimentId, workspaceId } as any });
      if (!experiment) throw new NotFoundException('Experiment not found');
      if (experiment.status !== ExperimentStatus.RUNNING) throw new BadRequestException('Experiment is not running');
      const variant = await m.getRepository(AnalyticsExperimentVariant).findOne({ where: { id: dto.variantId, workspaceId, experimentId } as any });
      if (!variant) throw new NotFoundException('Experiment variant not found');
      if (dto.assetId) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      }
      const repository = m.getRepository(AnalyticsExperimentEvent);
      const existing = await repository.findOne({ where: { workspaceId, experimentId, variantId: variant.id, subjectKey: dto.subjectKey, eventType: dto.eventType } as any });
      if (existing) return { ...existing, deduped: true };
      const row = await repository.save({
        workspaceId, experimentId, variantId: variant.id, assetId: dto.assetId ?? null,
        subjectKey: dto.subjectKey, eventType: dto.eventType,
        metricValue: dto.metricValue ?? null, metadata: dto.metadata ?? {},
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
      });
      await this.audit(m, workspaceId, actorId, 'analytics.experiment_event_recorded', 'analytics_experiment_event', row.id, { experimentId, eventType: row.eventType });
      await this.emit(m, workspaceId, 'analytics.experiment_event_recorded', 'analytics_experiment_event', row.id, { workspaceId, experimentId, variantId: variant.id, eventType: row.eventType });
      return { ...row, deduped: false };
    });
  }

  getExperimentResults(workspaceId: string, experimentId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const experiment = await m.getRepository(AnalyticsExperiment).findOne({ where: { id: experimentId, workspaceId } as any });
      if (!experiment) throw new NotFoundException('Experiment not found');
      const rows = await m.query(`
        SELECT v.key, v.is_control,
          COUNT(*) FILTER (WHERE e.event_type='exposure')::int AS exposures,
          COUNT(DISTINCT e.subject_key) FILTER (WHERE e.event_type='exposure')::int AS subjects,
          COUNT(*) FILTER (WHERE e.event_type='conversion')::int AS conversions,
          COUNT(*) FILTER (WHERE e.event_type='guardrail')::int AS guardrail_events,
          COALESCE(COUNT(*) FILTER (WHERE e.event_type='conversion')::numeric / NULLIF(COUNT(*) FILTER (WHERE e.event_type='exposure'), 0), 0)::text AS conversion_rate,
          COALESCE(AVG(e.metric_value) FILTER (WHERE e.event_type='conversion'), 0)::text AS average_value
        FROM analytics_experiment_variants v
        LEFT JOIN analytics_experiment_events e ON e.variant_id=v.id AND e.workspace_id=v.workspace_id
        WHERE v.workspace_id=$1 AND v.experiment_id=$2
        GROUP BY v.key, v.is_control
        ORDER BY v.is_control DESC, v.key
      `, [workspaceId, experimentId]) as Array<Record<string, unknown>>;
      return {
        experimentId,
        primaryMetric: experiment.primaryMetric,
        guardrails: experiment.guardrails,
        sampleSize: experiment.sampleSize,
        variants: rows,
      };
    });
  }

  private async propose(workspaceId: string, dto: ProposeRecommendationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.assetId) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      }
      if (dto.insightId) {
        const insight = await m.getRepository(AnalyticsInsight).findOne({ where: { id: dto.insightId, workspaceId } as any });
        if (!insight) throw new NotFoundException('Analytics insight not found');
      }
      const repository = m.getRepository(AnalyticsRecommendation);
      const key = dto.key ?? `recommendation:${dto.actionType}:${(dto.assetId ?? 'workspace').slice(0, 8)}:${Date.now()}`;
      const existing = await repository.findOne({ where: { workspaceId, key } as any });
      if (existing) return { ...existing, deduped: true };
      const row = await repository.save({
        workspaceId, key, assetId: dto.assetId ?? null, insightId: dto.insightId ?? null,
        actionType: dto.actionType, title: dto.title, rationale: dto.rationale,
        evidence: dto.evidence ?? {}, projectedImpact: dto.projectedImpact ?? {},
        confidence: dto.confidence, status: RecommendationStatus.PROPOSED,
        proposedBy: actorId ?? null, approvedBy: null, approvedAt: null, rejectedAt: null,
        executionStatus: RecommendationExecutionStatus.PENDING,
        executedAt: null, outcome: {}, metadata: { source: 'agent-assisted' },
      });
      await this.audit(m, workspaceId, actorId, 'analytics.recommendation_proposed', 'analytics_recommendation', row.id, { actionType: row.actionType });
      await this.emit(m, workspaceId, 'analytics.recommendation_proposed', 'analytics_recommendation', row.id, { workspaceId, recommendationId: row.id, actionType: row.actionType });
      return { ...row, deduped: false };
    });
  }

  proposeRecommendation(workspaceId: string, dto: ProposeRecommendationDto, actorId?: string) {
    return this.propose(workspaceId, dto, actorId);
  }

  proposeFromInsight(workspaceId: string, insightId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const insight = await m.getRepository(AnalyticsInsight).findOne({ where: { id: insightId, workspaceId } as any });
      if (!insight) throw new NotFoundException('Analytics insight not found');
      const actionType = insight.kind === AnalyticsInsightKind.REFRESH_CANDIDATE
        ? RecommendationActionType.REFRESH_TRIGGER
        : RecommendationActionType.CUSTOM;
      return this.propose(workspaceId, {
        insightId: insight.id,
        assetId: insight.assetId ?? undefined,
        actionType,
        title: `Recommendation: ${insight.title}`.slice(0, 160),
        rationale: insight.summary,
        evidence: insight.evidence,
        projectedImpact: insight.evidence,
        confidence: '0.8000',
      }, actorId);
    });
  }

  listRecommendations(workspaceId: string, query: ListRecommendationsQueryDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsRecommendation).find({
        where: {
          workspaceId,
          ...(query.assetId ? { assetId: query.assetId } : {}),
          ...(query.status ? { status: query.status } : {}),
        } as any,
        order: { createdAt: 'DESC' },
      }),
    );
  }

  decideRecommendation(workspaceId: string, recommendationId: string, dto: DecideRecommendationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const recommendation = await m.getRepository(AnalyticsRecommendation).findOne({ where: { id: recommendationId, workspaceId } as any });
      if (!recommendation) throw new NotFoundException('Recommendation not found');
      if (recommendation.status !== RecommendationStatus.PROPOSED) throw new BadRequestException('Recommendation is not awaiting a decision');
      await m.getRepository(AnalyticsRecommendationApproval).insert({
        workspaceId, recommendationId, decision: dto.decision, actorId: actorId ?? '', note: dto.note ?? null, decidedAt: new Date(),
      });
      recommendation.status = dto.decision === RecommendationApprovalDecision.APPROVE
        ? RecommendationStatus.APPROVED
        : RecommendationStatus.REJECTED;
      recommendation.approvedBy = actorId ?? null;
      recommendation.approvedAt = dto.decision === RecommendationApprovalDecision.APPROVE ? new Date() : null;
      recommendation.rejectedAt = dto.decision === RecommendationApprovalDecision.REJECT ? new Date() : null;
      const saved = await m.getRepository(AnalyticsRecommendation).save(recommendation);
      await this.audit(m, workspaceId, actorId, 'analytics.recommendation_decided', 'analytics_recommendation', saved.id, { decision: dto.decision });
      await this.emit(m, workspaceId, 'analytics.recommendation_decided', 'analytics_recommendation', saved.id, { workspaceId, recommendationId: saved.id, decision: dto.decision });
      return saved;
    });
  }

  executeRecommendation(workspaceId: string, recommendationId: string, dto: ExecuteRecommendationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const recommendation = await m.getRepository(AnalyticsRecommendation).findOne({ where: { id: recommendationId, workspaceId } as any });
      if (!recommendation) throw new NotFoundException('Recommendation not found');
      if (recommendation.status !== RecommendationStatus.APPROVED) throw new BadRequestException('Only approved recommendations can be executed');
      const repository = m.getRepository(AnalyticsRecommendationExecution);
      const existing = await repository.findOne({ where: { workspaceId, idempotencyKey: dto.idempotencyKey } as any });
      if (existing) return { ...existing, deduped: true };
      const row = await repository.save({
        workspaceId, recommendationId, idempotencyKey: dto.idempotencyKey,
        status: RecommendationExecutionStatus.PENDING, requestedBy: actorId ?? null,
        payload: dto.payload ?? {}, outcome: {}, errorMessage: null,
        requestedAt: new Date(), startedAt: null, finishedAt: null,
      });
      recommendation.executionStatus = RecommendationExecutionStatus.RUNNING;
      await m.getRepository(AnalyticsRecommendation).save(recommendation);
      await this.audit(m, workspaceId, actorId, 'analytics.recommendation_execution_requested', 'analytics_recommendation_execution', row.id, { recommendationId });
      await this.emit(m, workspaceId, 'analytics.recommendation_execution_requested', 'analytics_recommendation_execution', row.id, {
        workspaceId, executionId: row.id, recommendationId, idempotencyKey: row.idempotencyKey,
      });
      return { ...row, deduped: false };
    });
  }

  recordRecommendationOutcome(workspaceId: string, recommendationId: string, dto: RecordRecommendationOutcomeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const recommendation = await m.getRepository(AnalyticsRecommendation).findOne({ where: { id: recommendationId, workspaceId } as any });
      if (!recommendation) throw new NotFoundException('Recommendation not found');
      if (recommendation.status !== RecommendationStatus.EXECUTED) throw new BadRequestException('Recommendation has not been executed');
      recommendation.outcome = dto.outcome;
      recommendation.metadata = { ...recommendation.metadata, ...(dto.note ? { outcomeNote: dto.note } : {}) };
      const saved = await m.getRepository(AnalyticsRecommendation).save(recommendation);
      await this.audit(m, workspaceId, actorId, 'analytics.recommendation_outcome_recorded', 'analytics_recommendation', saved.id, {});
      await this.emit(m, workspaceId, 'analytics.recommendation_outcome_recorded', 'analytics_recommendation', saved.id, { workspaceId, recommendationId: saved.id });
      return saved;
    });
  }
}
