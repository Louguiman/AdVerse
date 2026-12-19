import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AnalyticsForecast,
  AnalyticsForecastScenario,
  AnalyticsForecastStatus,
  AnalyticsInsight,
  AnalyticsInsightKind,
  AnalyticsInsightStatus,
  AnalyticsInvestigation,
  Asset,
  AssetPerformanceLifecycle,
  AssetPerformanceScore,
  AuditLog,
  AnalyticsScoreStatus,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { CreateInvestigationDto } from './dto/create-investigation.dto';
import { DetectInsightsDto } from './dto/detect-insights.dto';
import { GenerateForecastsDto } from './dto/generate-forecasts.dto';
import { ListForecastsQueryDto } from './dto/list-forecasts-query.dto';
import { ListInsightsQueryDto } from './dto/list-insights-query.dto';
import { RecordForecastOutcomeDto } from './dto/record-forecast-outcome.dto';
import { RefreshAssetScoreDto } from './dto/refresh-asset-score.dto';
import { UpdateInsightStatusDto } from './dto/update-insight-status.dto';
import { UpdateInvestigationDto } from './dto/update-investigation.dto';

@Injectable()
export class AnalyticsIntelligenceService {
  constructor(private readonly dataSource: DataSource) {}

  private async audit(manager: EntityManager, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any } as any);
  }

  private async emit(manager: EntityManager, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await manager.getRepository(OutboxEvent).insert({ workspaceId, eventType, aggregateType, aggregateId, payload: payload as any } as any);
  }

  private windowFor(dto: { windowStart?: string; windowEnd?: string }, days: number) {
    const windowStart = dto.windowStart ? new Date(dto.windowStart) : new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const windowEnd = dto.windowEnd ? new Date(dto.windowEnd) : new Date();
    if (windowStart >= windowEnd) throw new BadRequestException('Window start must be before window end');
    return { windowStart, windowEnd };
  }

  private lifecycleFor(score: number): AssetPerformanceLifecycle {
    if (score >= 80) return AssetPerformanceLifecycle.MATURE;
    if (score >= 60) return AssetPerformanceLifecycle.GROW;
    if (score >= 40) return AssetPerformanceLifecycle.BUILD;
    if (score >= 20) return AssetPerformanceLifecycle.REFRESH;
    return AssetPerformanceLifecycle.DISCOVER;
  }

  private async upsertInsight(manager: EntityManager, workspaceId: string, insight: {
    insightKey: string;
    assetId?: string | null;
    kind: AnalyticsInsightKind;
    severity: string;
    title: string;
    summary: string;
    metricKey?: string | null;
    evidence: Record<string, unknown>;
    metadata?: Record<string, unknown>;
  }) {
    const repository = manager.getRepository(AnalyticsInsight);
    const existing = await repository.findOne({ where: { workspaceId, insightKey: insight.insightKey } as any });
    if (existing) return { row: existing, created: false };
    const row = await repository.save({
      workspaceId, insightKey: insight.insightKey, assetId: insight.assetId ?? null,
      kind: insight.kind, status: AnalyticsInsightStatus.OPEN, severity: insight.severity,
      title: insight.title, summary: insight.summary, metricKey: insight.metricKey ?? null,
      evidence: insight.evidence, metadata: insight.metadata ?? {},
      detectedAt: new Date(), resolvedAt: null,
    });
    return { row, created: true };
  }

  listAssetScores(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AssetPerformanceScore).find({ where: { workspaceId, assetId } as any, order: { version: 'DESC' } }),
    );
  }

  latestAssetScore(workspaceId: string, assetId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const row = await m.getRepository(AssetPerformanceScore).findOne({
        where: { workspaceId, assetId, status: AnalyticsScoreStatus.ACTIVE } as any,
        order: { computedAt: 'DESC' },
      });
      if (!row) throw new NotFoundException('Asset performance score not found');
      return row;
    });
  }

  refreshAssetScore(workspaceId: string, assetId: string, dto: RefreshAssetScoreDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await m.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any });
      if (!asset) throw new NotFoundException('Asset not found');
      const { windowStart, windowEnd } = this.windowFor(dto, 30);
      const params = [workspaceId, assetId, windowStart, windowEnd];
      const audience = await m.query(
        `SELECT COUNT(*)::int AS events, COUNT(DISTINCT stream_id)::int AS streams FROM analytics_event_envelopes WHERE workspace_id=$1 AND asset_id=$2 AND status='processed' AND occurred_at BETWEEN $3 AND $4`,
        params,
      ) as Array<{ events: number; streams: number }>;
      const content = await m.query(
        `SELECT COUNT(*)::int AS events FROM analytics_event_envelopes WHERE workspace_id=$1 AND asset_id=$2 AND status='processed' AND occurred_at BETWEEN $3 AND $4 AND COALESCE(normalized_payload->>'path','') <> ''`,
        params,
      ) as Array<{ events: number }>;
      const revenue = await m.query(
        `SELECT COALESCE(SUM(amount), 0)::text AS amount, COUNT(*)::int AS attributions FROM monetization_attributions WHERE workspace_id=$1 AND asset_id=$2 AND created_at BETWEEN $3 AND $4`,
        params,
      ) as Array<{ amount: string; attributions: number }>;
      const financial = await m.query(
        `SELECT COALESCE(SUM(fe.amount), 0)::text AS amount, COUNT(*)::int AS entries FROM finance_entries fe JOIN finance_transactions ft ON ft.id=fe.transaction_id AND ft.workspace_id=fe.workspace_id WHERE fe.workspace_id=$1 AND fe.asset_id=$2 AND ft.status='posted' AND ft.occurred_at BETWEEN $3 AND $4`,
        params,
      ) as Array<{ amount: string; entries: number }>;
      const ops = await m.query(
        `SELECT COUNT(*)::int AS runs FROM agent_runs WHERE workspace_id=$1 AND input->>'assetId'=$2 AND created_at BETWEEN $3 AND $4`,
        params,
      ) as Array<{ runs: number }>;
      const audienceEvents = audience[0]?.events ?? 0;
      const contentEvents = content[0]?.events ?? 0;
      const revenueAmount = revenue[0]?.amount ?? '0';
      const financialAmount = financial[0]?.amount ?? '0';
      const opsRuns = ops[0]?.runs ?? 0;
      const scored = await m.query(`
        SELECT
          (LEAST($1::numeric,100)*0.25 + LEAST($2::numeric,100)*0.15 + LEAST($3::numeric,100)*0.30 + LEAST($4::numeric,100)*0.20 + LEAST($5::numeric,100)*0.10)::numeric(5,2) AS score,
          LEAST(1, (($1::numeric+$2::numeric+$3::numeric+$4::numeric+$5::numeric)/100))::numeric(5,4) AS confidence,
          ((CASE WHEN $1::numeric>0 THEN 1 ELSE 0 END + CASE WHEN $2::numeric>0 THEN 1 ELSE 0 END + CASE WHEN $3::numeric>0 THEN 1 ELSE 0 END + CASE WHEN $4::numeric>0 THEN 1 ELSE 0 END + CASE WHEN $5::numeric>0 THEN 1 ELSE 0 END)/5.0)::numeric(5,4) AS data_completeness
      `, [audienceEvents, contentEvents, revenueAmount, financialAmount, opsRuns]) as Array<{ score: string; confidence: string; data_completeness: string }>;
      const scoreValue = Number(scored[0].score);
      const lifecycle = this.lifecycleFor(scoreValue);
      const previous = await m.getRepository(AssetPerformanceScore).findOne({
        where: { workspaceId, assetId, status: AnalyticsScoreStatus.ACTIVE } as any,
        order: { computedAt: 'DESC' },
      });
      const version = (previous?.version ?? 0) + 1;
      await m.getRepository(AssetPerformanceScore).update(
        { workspaceId, assetId, status: AnalyticsScoreStatus.ACTIVE } as any,
        { status: AnalyticsScoreStatus.STALE },
      );
      const components = {
        audience: { events: audienceEvents, streams: audience[0]?.streams ?? 0, weight: 0.25 },
        content: { events: contentEvents, weight: 0.15 },
        revenue: { amount: revenueAmount, attributions: revenue[0]?.attributions ?? 0, weight: 0.30 },
        financial: { amount: financialAmount, entries: financial[0]?.entries ?? 0, weight: 0.20 },
        ops: { runs: opsRuns, weight: 0.10 },
      };
      const evidence = {
        window: { start: windowStart.toISOString(), end: windowEnd.toISOString() },
        thresholds: { discover: 20, refresh: 40, build: 60, grow: 80, mature: 100 },
        previousLifecycle: previous?.lifecycle ?? null,
      };
      const row = await m.getRepository(AssetPerformanceScore).save({
        workspaceId, assetId, version, score: scored[0].score,
        confidence: scored[0].confidence, dataCompleteness: scored[0].data_completeness,
        lifecycle, components, evidence, status: AnalyticsScoreStatus.ACTIVE, computedAt: new Date(),
      });
      if (previous && previous.lifecycle !== lifecycle) {
        const insight = await this.upsertInsight(m, workspaceId, {
          insightKey: `lifecycle:${assetId.slice(0, 8)}:${version}`,
          assetId, kind: AnalyticsInsightKind.LIFECYCLE_CHANGE, severity: 'info',
          title: 'Asset lifecycle changed',
          summary: `Lifecycle moved from ${previous.lifecycle} to ${lifecycle}`,
          metricKey: 'performance_score',
          evidence: { previousLifecycle: previous.lifecycle, lifecycle, score: scored[0].score },
          metadata: { scoreId: row.id },
        });
        if (insight.created) {
          await this.audit(m, workspaceId, actorId, 'analytics.insight_detected', 'analytics_insight', insight.row.id, { kind: insight.row.kind });
          await this.emit(m, workspaceId, 'analytics.insight_detected', 'analytics_insight', insight.row.id, { workspaceId, insightId: insight.row.id, assetId });
        }
      }
      await this.audit(m, workspaceId, actorId, 'analytics.asset_score_refreshed', 'asset_performance_score', row.id, { assetId, version, score: row.score });
      await this.emit(m, workspaceId, 'analytics.asset_score_refreshed', 'asset_performance_score', row.id, { workspaceId, assetId, scoreId: row.id, score: row.score, lifecycle: row.lifecycle });
      return row;
    });
  }

  detectInsights(workspaceId: string, dto: DetectInsightsDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
      if (!asset) throw new NotFoundException('Asset not found');
      const { windowStart, windowEnd } = this.windowFor(dto, 7);
      const duration = windowEnd.getTime() - windowStart.getTime();
      const previousStart = new Date(windowStart.getTime() - duration);
      const metricClause = dto.metricKey ? `AND payload->>'metricKey' = $7` : '';
      const params = dto.metricKey
        ? [workspaceId, dto.assetId, windowStart, windowEnd, previousStart, windowStart, dto.metricKey]
        : [workspaceId, dto.assetId, windowStart, windowEnd, previousStart, windowStart];
      const counts = await m.query(`
        SELECT
          COUNT(*) FILTER (WHERE occurred_at BETWEEN $3 AND $4)::int AS current_events,
          COUNT(*) FILTER (WHERE occurred_at BETWEEN $5 AND $6)::int AS previous_events
        FROM analytics_event_envelopes
        WHERE workspace_id=$1 AND asset_id=$2 AND status='processed' ${metricClause}
      `, params) as Array<{ current_events: number; previous_events: number }>;
      const currentEvents = counts[0]?.current_events ?? 0;
      const previousEvents = counts[0]?.previous_events ?? 0;
      const stamp = windowStart.toISOString().slice(0, 13);
      const base = `${dto.assetId.slice(0, 8)}:${(dto.metricKey ?? 'events').slice(0, 24)}:${stamp}`;
      const insights: Array<{ row: AnalyticsInsight; created: boolean }> = [];
      if (previousEvents > 0 && currentEvents < previousEvents * 0.7) {
        insights.push(await this.upsertInsight(m, workspaceId, {
          insightKey: `anomaly:${base}`, assetId: dto.assetId, kind: AnalyticsInsightKind.ANOMALY,
          severity: 'warning', title: 'Traffic anomaly detected',
          summary: `Events fell from ${previousEvents} to ${currentEvents}`,
          metricKey: dto.metricKey ?? 'events',
          evidence: { currentEvents, previousEvents, dropRatio: currentEvents / previousEvents },
          metadata: { detector: 'window-comparison' },
        }));
      }
      if (currentEvents > 0) {
        insights.push(await this.upsertInsight(m, workspaceId, {
          insightKey: `refresh:${base}`, assetId: dto.assetId, kind: AnalyticsInsightKind.REFRESH_CANDIDATE,
          severity: 'info', title: 'Content refresh candidate',
          summary: `${currentEvents} processed events in the evaluation window`,
          metricKey: dto.metricKey ?? 'events',
          evidence: { currentEvents, previousEvents },
          metadata: { detector: 'content-activity' },
        }));
      }
      let created = 0;
      let deduped = 0;
      for (const insight of insights) {
        if (!insight.created) {
          deduped += 1;
          continue;
        }
        created += 1;
        await this.audit(m, workspaceId, actorId, 'analytics.insight_detected', 'analytics_insight', insight.row.id, { kind: insight.row.kind });
        await this.emit(m, workspaceId, 'analytics.insight_detected', 'analytics_insight', insight.row.id, { workspaceId, insightId: insight.row.id, assetId: dto.assetId, kind: insight.row.kind });
      }
      return { created, deduped, insights: insights.map((insight) => insight.row) };
    });
  }

  listInsights(workspaceId: string, query: ListInsightsQueryDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsInsight).find({
        where: {
          workspaceId,
          ...(query.assetId ? { assetId: query.assetId } : {}),
          ...(query.kind ? { kind: query.kind } : {}),
          ...(query.status ? { status: query.status } : {}),
        } as any,
        order: { detectedAt: 'DESC' },
      }),
    );
  }

  updateInsightStatus(workspaceId: string, insightId: string, dto: UpdateInsightStatusDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const insight = await m.getRepository(AnalyticsInsight).findOne({ where: { id: insightId, workspaceId } as any });
      if (!insight) throw new NotFoundException('Analytics insight not found');
      insight.status = dto.status;
      if (dto.status === AnalyticsInsightStatus.RESOLVED) insight.resolvedAt = new Date();
      const saved = await m.getRepository(AnalyticsInsight).save(insight);
      await this.audit(m, workspaceId, actorId, 'analytics.insight_status_changed', 'analytics_insight', saved.id, { status: saved.status });
      await this.emit(m, workspaceId, 'analytics.insight_status_changed', 'analytics_insight', saved.id, { workspaceId, insightId: saved.id, status: saved.status });
      return saved;
    });
  }

  createInvestigation(workspaceId: string, insightId: string, dto: CreateInvestigationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const insight = await m.getRepository(AnalyticsInsight).findOne({ where: { id: insightId, workspaceId } as any });
      if (!insight) throw new NotFoundException('Analytics insight not found');
      const repository = m.getRepository(AnalyticsInvestigation);
      const existing = await repository.findOne({ where: { workspaceId, insightId } as any });
      if (existing) return { ...existing, deduped: true };
      const row = await repository.save({
        workspaceId, insightId, status: 'open', ownerId: dto.ownerId ?? actorId ?? null,
        notes: dto.notes ?? [], outcome: null, openedAt: new Date(), closedAt: null,
      });
      if (insight.status === AnalyticsInsightStatus.OPEN) {
        insight.status = AnalyticsInsightStatus.INVESTIGATING;
        await m.getRepository(AnalyticsInsight).save(insight);
      }
      await this.audit(m, workspaceId, actorId, 'analytics.investigation_created', 'analytics_investigation', row.id, { insightId });
      await this.emit(m, workspaceId, 'analytics.investigation_created', 'analytics_investigation', row.id, { workspaceId, investigationId: row.id, insightId });
      return { ...row, deduped: false };
    });
  }

  updateInvestigation(workspaceId: string, investigationId: string, dto: UpdateInvestigationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(AnalyticsInvestigation).findOne({ where: { id: investigationId, workspaceId } as any });
      if (!row) throw new NotFoundException('Analytics investigation not found');
      row.status = dto.status;
      row.notes = [...(row.notes ?? []), ...(dto.note ? [dto.note] : [])];
      if (dto.outcome) row.outcome = dto.outcome;
      if (dto.status === 'concluded') row.closedAt = new Date();
      const saved = await m.getRepository(AnalyticsInvestigation).save(row);
      await this.audit(m, workspaceId, actorId, 'analytics.investigation_updated', 'analytics_investigation', saved.id, { status: saved.status });
      await this.emit(m, workspaceId, 'analytics.investigation_updated', 'analytics_investigation', saved.id, { workspaceId, investigationId: saved.id, status: saved.status });
      return saved;
    });
  }

  generateForecasts(workspaceId: string, dto: GenerateForecastsDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.assetId) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      }
      const { windowStart, windowEnd } = this.windowFor(dto, 30);
      const assetClause = dto.assetId ? `AND e.asset_id = $2` : '';
      const baselineRows = await m.query(`
        SELECT COALESCE(SUM(CASE WHEN (e.payload->>'value') ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN (e.payload->>'value')::numeric ELSE 0 END), 0)::text AS baseline,
          COUNT(*)::int AS samples
        FROM analytics_event_envelopes e
        WHERE e.workspace_id=$1 AND e.status='processed' AND e.occurred_at BETWEEN $3 AND $4
          AND e.payload->>'metricKey'=$5 ${assetClause}
      `, [workspaceId, dto.assetId ?? '', windowStart, windowEnd, dto.metricKey]) as Array<{ baseline: string; samples: number }>;
      const baseline = baselineRows[0]?.baseline ?? '0';
      const samples = baselineRows[0]?.samples ?? 0;
      const generatedAt = new Date();
      const stamp = `${generatedAt.toISOString().slice(0, 10)}:${dto.horizonDays}`;
      const forecastKey = `forecast:${(dto.assetId ?? 'workspace').slice(0, 8)}:${dto.metricKey.slice(0, 24)}:${stamp}`;
      const repository = m.getRepository(AnalyticsForecast);
      const scenarios = [
        { scenario: AnalyticsForecastScenario.CONSERVATIVE, multiplier: '0.8' },
        { scenario: AnalyticsForecastScenario.BASE, multiplier: '1' },
        { scenario: AnalyticsForecastScenario.OPTIMISTIC, multiplier: '1.2' },
      ];
      const rows: AnalyticsForecast[] = [];
      let deduped = false;
      for (const entry of scenarios) {
        const key = `${forecastKey}:${entry.scenario}`;
        const existing = await repository.findOne({ where: { workspaceId, forecastKey: key } as any });
        if (existing) {
          deduped = true;
          rows.push(existing);
          continue;
        }
        const computed = await m.query(
          `SELECT ($1::numeric * $2::numeric * $3::numeric)::numeric(24,6) AS value`,
          [baseline, entry.multiplier, dto.horizonDays],
        ) as Array<{ value: string }>;
        const row = await repository.save({
          workspaceId, forecastKey: key, assetId: dto.assetId ?? null, metricKey: dto.metricKey,
          scenario: entry.scenario, horizonDays: dto.horizonDays, value: computed[0].value,
          lowerBound: computed[0].value, upperBound: computed[0].value,
          assumptions: {
            baseline, samples, multiplier: entry.multiplier, horizonDays: dto.horizonDays,
            window: { start: windowStart.toISOString(), end: windowEnd.toISOString() },
            note: 'Estimate based on observed processed events; not a guarantee',
          },
          status: AnalyticsForecastStatus.ACTIVE, generatedAt,
          actualValue: null, outcomeRecordedAt: null,
        });
        rows.push(row);
        await this.audit(m, workspaceId, actorId, 'analytics.forecast_generated', 'analytics_forecast', row.id, { metricKey: row.metricKey, scenario: row.scenario });
        await this.emit(m, workspaceId, 'analytics.forecast_generated', 'analytics_forecast', row.id, { workspaceId, forecastId: row.id, metricKey: row.metricKey, scenario: row.scenario });
      }
      return { rows, deduped };
    });
  }

  listForecasts(workspaceId: string, query: ListForecastsQueryDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsForecast).find({
        where: {
          workspaceId,
          ...(query.assetId ? { assetId: query.assetId } : {}),
          ...(query.metricKey ? { metricKey: query.metricKey } : {}),
          ...(query.scenario ? { scenario: query.scenario } : {}),
        } as any,
        order: { generatedAt: 'DESC' },
      }),
    );
  }

  recordForecastOutcome(workspaceId: string, forecastId: string, dto: RecordForecastOutcomeDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(AnalyticsForecast).findOne({ where: { id: forecastId, workspaceId } as any });
      if (!row) throw new NotFoundException('Analytics forecast not found');
      row.actualValue = dto.actualValue;
      row.outcomeRecordedAt = new Date();
      row.status = AnalyticsForecastStatus.OUTCOME_RECORDED;
      if (dto.note) {
        row.assumptions = { ...row.assumptions, outcomeNote: dto.note };
      }
      const saved = await m.getRepository(AnalyticsForecast).save(row);
      await this.audit(m, workspaceId, actorId, 'analytics.forecast_outcome_recorded', 'analytics_forecast', saved.id, { actualValue: saved.actualValue });
      await this.emit(m, workspaceId, 'analytics.forecast_outcome_recorded', 'analytics_forecast', saved.id, { workspaceId, forecastId: saved.id, actualValue: saved.actualValue });
      return saved;
    });
  }
}
