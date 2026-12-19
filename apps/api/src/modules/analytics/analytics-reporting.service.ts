import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import {
  AnalyticsConnection,
  AnalyticsExternalReportRun,
  AnalyticsExternalReportRunStatus,
  AnalyticsFeedKind,
  AnalyticsReportScope,
  AnalyticsReportSnapshot,
  AnalyticsReportSnapshotStatus,
  Asset,
  AuditLog,
  OutboxEvent,
  Portfolio,
  withWorkspaceContext,
} from '@adverse/database';
import { AnalyticsDashboardQueryDto } from './dto/analytics-dashboard-query.dto';
import { CreateAnalyticsExternalReportRunDto } from './dto/create-analytics-external-report-run.dto';
import { ListAnalyticsExternalReportRunsDto } from './dto/list-analytics-external-report-runs.dto';

const FEED_DEFINITIONS = [
  { feedKind: AnalyticsFeedKind.AUDIENCE, metrics: ['events', 'streams'], dimensions: ['path', 'device', 'country'], source: 'internal' },
  { feedKind: AnalyticsFeedKind.ACQUISITION, metrics: ['events'], dimensions: ['source'], source: 'internal' },
  { feedKind: AnalyticsFeedKind.SEARCH, metrics: ['recordsCount'], dimensions: ['providerKey'], source: 'external' },
  { feedKind: AnalyticsFeedKind.CONTENT, metrics: ['events'], dimensions: ['path'], source: 'internal' },
  { feedKind: AnalyticsFeedKind.REVENUE, metrics: ['amount', 'attributions'], dimensions: ['currency'], source: 'monetization' },
  { feedKind: AnalyticsFeedKind.FINANCIAL, metrics: ['amount', 'entries'], dimensions: ['side', 'currency'], source: 'finance' },
  { feedKind: AnalyticsFeedKind.OPS, metrics: ['runs'], dimensions: ['status'], source: 'ops' },
];

@Injectable()
export class AnalyticsReportingService {
  constructor(private readonly dataSource: DataSource) {}

  private async audit(manager: EntityManager, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any } as any);
  }

  private async emit(manager: EntityManager, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await manager.getRepository(OutboxEvent).insert({ workspaceId, eventType, aggregateType, aggregateId, payload: payload as any } as any);
  }

  listFeedDefinitions() {
    return FEED_DEFINITIONS;
  }

  private windowFor(query: AnalyticsDashboardQueryDto) {
    const windowStart = query.windowStart ? new Date(query.windowStart) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const windowEnd = query.windowEnd ? new Date(query.windowEnd) : new Date();
    if (windowStart >= windowEnd) throw new BadRequestException('Window start must be before window end');
    return { windowStart, windowEnd };
  }

  private joinAndWhere(alias: string, scope: AnalyticsReportScope) {
    if (scope === AnalyticsReportScope.ASSET) {
      return { from: '', where: `${alias}.asset_id = $2` };
    }
    return {
      from: `JOIN assets a ON a.id = ${alias}.asset_id AND a.workspace_id = ${alias}.workspace_id`,
      where: 'a.portfolio_id = $2',
    };
  }

  private currencyClause(alias: string, query: AnalyticsDashboardQueryDto) {
    return query.currency ? `AND ${alias}.currency = $5` : '';
  }

  private params(workspaceId: string, scopeId: string, windowStart: Date, windowEnd: Date, query: AnalyticsDashboardQueryDto) {
    return query.currency
      ? [workspaceId, scopeId, windowStart, windowEnd, query.currency]
      : [workspaceId, scopeId, windowStart, windowEnd];
  }

  private async buildFeed(
    manager: EntityManager,
    workspaceId: string,
    scope: AnalyticsReportScope,
    scopeId: string,
    query: AnalyticsDashboardQueryDto,
    windowStart: Date,
    windowEnd: Date,
    feedKind: AnalyticsFeedKind,
  ): Promise<unknown> {
    const params = this.params(workspaceId, scopeId, windowStart, windowEnd, query);
    if (feedKind === AnalyticsFeedKind.AUDIENCE) {
      const { from, where } = this.joinAndWhere('e', scope);
      const rows = await manager.query(
        `SELECT COUNT(*)::int AS events, COUNT(DISTINCT e.stream_id)::int AS streams FROM analytics_event_envelopes e ${from} WHERE e.workspace_id=$1 AND ${where} AND e.status='processed' AND e.occurred_at BETWEEN $3 AND $4`,
        params,
      ) as Array<{ events: number; streams: number }>;
      return rows[0] ?? { events: 0, streams: 0 };
    }
    if (feedKind === AnalyticsFeedKind.ACQUISITION) {
      const { from, where } = this.joinAndWhere('e', scope);
      return manager.query(
        `SELECT COALESCE(e.normalized_payload->>'source', 'direct') AS source, COUNT(*)::int AS events FROM analytics_event_envelopes e ${from} WHERE e.workspace_id=$1 AND ${where} AND e.status='processed' AND e.occurred_at BETWEEN $3 AND $4 GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
        params,
      );
    }
    if (feedKind === AnalyticsFeedKind.CONTENT) {
      const { from, where } = this.joinAndWhere('e', scope);
      return manager.query(
        `SELECT COALESCE(e.normalized_payload->>'path', 'unknown') AS path, COUNT(*)::int AS events FROM analytics_event_envelopes e ${from} WHERE e.workspace_id=$1 AND ${where} AND e.status='processed' AND e.occurred_at BETWEEN $3 AND $4 GROUP BY 1 ORDER BY 2 DESC LIMIT 20`,
        params,
      );
    }
    if (feedKind === AnalyticsFeedKind.SEARCH) {
      return manager.query(
        `SELECT provider_key, status, records_count::int AS records_count FROM analytics_external_report_runs WHERE workspace_id=$1 AND feed_kind='search' AND requested_at BETWEEN $3 AND $4 ORDER BY requested_at DESC LIMIT 20`,
        params,
      );
    }
    if (feedKind === AnalyticsFeedKind.REVENUE) {
      const { from, where } = this.joinAndWhere('ma', scope);
      return manager.query(
        `SELECT ma.currency, SUM(ma.amount)::text AS amount, COUNT(*)::int AS attributions FROM monetization_attributions ma ${from} WHERE ma.workspace_id=$1 AND ${where} AND ma.created_at BETWEEN $3 AND $4 ${this.currencyClause('ma', query)} GROUP BY ma.currency ORDER BY ma.currency`,
        params,
      );
    }
    if (feedKind === AnalyticsFeedKind.FINANCIAL) {
      const { from, where } = this.joinAndWhere('fe', scope);
      return manager.query(
        `SELECT fe.side, fe.currency, SUM(fe.amount)::text AS amount, COUNT(*)::int AS entries FROM finance_entries fe JOIN finance_transactions ft ON ft.id=fe.transaction_id AND ft.workspace_id=fe.workspace_id ${from} WHERE fe.workspace_id=$1 AND ${where} AND ft.status='posted' AND ft.occurred_at BETWEEN $3 AND $4 ${this.currencyClause('fe', query)} GROUP BY fe.side, fe.currency ORDER BY fe.side, fe.currency`,
        params,
      );
    }
    const opsFrom = scope === AnalyticsReportScope.ASSET
      ? ''
      : `JOIN assets a ON a.workspace_id=ar.workspace_id AND a.id::text = ar.input->>'assetId'`;
    const opsWhere = scope === AnalyticsReportScope.ASSET
      ? `ar.input->>'assetId' = $2`
      : 'a.portfolio_id = $2';
    return manager.query(
      `SELECT ar.status, COUNT(*)::int AS runs FROM agent_runs ar ${opsFrom} WHERE ar.workspace_id=$1 AND ${opsWhere} AND ar.created_at BETWEEN $3 AND $4 GROUP BY ar.status ORDER BY ar.status`,
      params,
    );
  }

  private async saveSnapshot(
    manager: EntityManager,
    workspaceId: string,
    scope: AnalyticsReportScope,
    scopeId: string,
    query: AnalyticsDashboardQueryDto,
    windowStart: Date,
    windowEnd: Date,
    data: Record<string, unknown>,
    actorId?: string,
  ) {
    const requestKey = createHash('sha256').update(JSON.stringify({ workspaceId, scope, scopeId, query, windowStart, windowEnd })).digest('hex');
    const repository = manager.getRepository(AnalyticsReportSnapshot);
    const existing = await repository.findOne({ where: { workspaceId, requestKey } as any });
    const filters = {
      assetId: scope === AnalyticsReportScope.ASSET ? scopeId : null,
      portfolioId: scope === AnalyticsReportScope.PORTFOLIO ? scopeId : null,
      currency: query.currency ?? null,
      feed: query.feed ?? null,
    };
    let snapshotId: string;
    if (existing) {
      existing.data = data;
      existing.status = AnalyticsReportSnapshotStatus.SUCCEEDED;
      existing.generatedAt = new Date();
      existing.errorMessage = null;
      const saved = await repository.save(existing);
      snapshotId = saved.id;
    } else {
      const saved = await repository.save({
        workspaceId, requestKey, scope,
        assetId: scope === AnalyticsReportScope.ASSET ? scopeId : null,
        portfolioId: scope === AnalyticsReportScope.PORTFOLIO ? scopeId : null,
        feedKind: query.feed ?? AnalyticsFeedKind.AUDIENCE,
        windowStart, windowEnd, filters, data,
        status: AnalyticsReportSnapshotStatus.SUCCEEDED,
        errorMessage: null, generatedAt: new Date(),
      } as any);
      snapshotId = saved.id;
    }
    await this.audit(manager, workspaceId, actorId, 'analytics.dashboard_generated', 'analytics_report_snapshot', snapshotId, { scope, scopeId, requestKey });
    return requestKey;
  }

  private buildDashboard(workspaceId: string, scope: AnalyticsReportScope, scopeId: string, query: AnalyticsDashboardQueryDto, actorId?: string) {
    const { windowStart, windowEnd } = this.windowFor(query);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (scope === AnalyticsReportScope.ASSET) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: scopeId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      } else {
        const portfolio = await m.getRepository(Portfolio).findOne({ where: { id: scopeId, workspaceId } as any });
        if (!portfolio) throw new NotFoundException('Portfolio not found');
      }
      const feedKinds = query.feed ? [query.feed] : Object.values(AnalyticsFeedKind);
      const feeds: Record<string, unknown> = {};
      for (const feedKind of feedKinds) {
        feeds[feedKind] = await this.buildFeed(m, workspaceId, scope, scopeId, query, windowStart, windowEnd, feedKind);
      }
      const data: Record<string, unknown> = {
        scope,
        scopeId,
        window: { start: windowStart.toISOString(), end: windowEnd.toISOString() },
        currency: query.currency ?? null,
        feeds,
      };
      const requestKey = await this.saveSnapshot(m, workspaceId, scope, scopeId, query, windowStart, windowEnd, data, actorId);
      return { requestKey, ...data };
    });
  }

  assetDashboard(workspaceId: string, query: AnalyticsDashboardQueryDto, actorId?: string) {
    if (!query.assetId) throw new BadRequestException('assetId is required');
    if (query.portfolioId) throw new BadRequestException('portfolioId is not allowed for asset dashboards');
    return this.buildDashboard(workspaceId, AnalyticsReportScope.ASSET, query.assetId, query, actorId);
  }

  portfolioDashboard(workspaceId: string, query: AnalyticsDashboardQueryDto, actorId?: string) {
    if (!query.portfolioId) throw new BadRequestException('portfolioId is required');
    if (query.assetId) throw new BadRequestException('assetId is not allowed for portfolio dashboards');
    return this.buildDashboard(workspaceId, AnalyticsReportScope.PORTFOLIO, query.portfolioId, query, actorId);
  }

  requestExternalReportRun(workspaceId: string, dto: CreateAnalyticsExternalReportRunDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const connection = await m.getRepository(AnalyticsConnection).findOne({ where: { id: dto.connectionId, workspaceId, deletedAt: IsNull() } as any });
      if (!connection) throw new NotFoundException('Analytics connection not found');
      const windowStart = new Date(dto.windowStart);
      const windowEnd = new Date(dto.windowEnd);
      if (windowStart >= windowEnd) throw new BadRequestException('Window start must be before window end');
      const repository = m.getRepository(AnalyticsExternalReportRun);
      const existing = await repository.findOne({
        where: {
          workspaceId, connectionId: connection.id, providerKey: dto.providerKey,
          feedKind: dto.feedKind, windowStart, windowEnd,
        } as any,
      });
      if (existing) return { ...existing, deduped: true };
      const row = await repository.save({
        workspaceId, connectionId: connection.id, providerKey: dto.providerKey,
        feedKind: dto.feedKind, windowStart, windowEnd,
        status: AnalyticsExternalReportRunStatus.REQUESTED, recordsCount: 0,
        payload: {}, errorMessage: null, requestedAt: new Date(), startedAt: null, finishedAt: null,
      });
      await this.audit(m, workspaceId, actorId, 'analytics.external_report_requested', 'analytics_external_report_run', row.id, { providerKey: row.providerKey, feedKind: row.feedKind });
      await this.emit(m, workspaceId, 'analytics.external_report_requested', 'analytics_external_report_run', row.id, {
        workspaceId, runId: row.id, connectionId: row.connectionId,
        providerKey: row.providerKey, feedKind: row.feedKind,
        windowStart: row.windowStart.toISOString(), windowEnd: row.windowEnd.toISOString(),
      });
      return { ...row, deduped: false };
    });
  }

  listExternalReportRuns(workspaceId: string, query: ListAnalyticsExternalReportRunsDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsExternalReportRun).find({
        where: {
          workspaceId,
          ...(query.feedKind ? { feedKind: query.feedKind } : {}),
          ...(query.status ? { status: query.status } : {}),
        } as any,
        order: { requestedAt: 'DESC' },
      }),
    );
  }

  getSnapshot(workspaceId: string, requestKey: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const snapshot = await m.getRepository(AnalyticsReportSnapshot).findOne({ where: { workspaceId, requestKey } as any });
      if (!snapshot) throw new NotFoundException('Analytics report snapshot not found');
      return snapshot;
    });
  }
}
