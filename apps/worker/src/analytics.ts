import { EntityManager, In } from 'typeorm';
import {
  AppDataSource,
  AuditLog,
  AnalyticsAggregate,
  AnalyticsEventEnvelope,
  AnalyticsExternalReportRun,
  AnalyticsExternalReportRunStatus,
  AnalyticsEventStatus,
  AnalyticsIngestionError,
  AnalyticsIngestionJob,
  AnalyticsIngestionJobStatus,
  AnalyticsStream,
  AnalyticsRecommendation,
  AnalyticsRecommendationExecution,
  RecommendationExecutionStatus,
  RecommendationStatus,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';

type IngestionRequestedInput = { workspaceId: string; jobId: string };
type EventReceivedInput = { workspaceId: string; eventId: string };
type ExternalReportRequestedInput = { workspaceId: string; runId: string };
type RecommendationExecutionRequestedInput = { workspaceId: string; executionId: string };

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'analytics.metric_definition_created',
  'analytics.metric_definition_activated',
  'analytics.source_created',
  'analytics.source_status_changed',
  'analytics.connection_created',
  'analytics.stream_created',
  'analytics.stream_status_changed',
  'analytics.schema_created',
  'analytics.schema_activated',
  'analytics.ingestion_completed',
  'analytics.event_processed',
  'analytics.external_report_completed',
  'analytics.asset_score_refreshed',
  'analytics.insight_detected',
  'analytics.insight_status_changed',
  'analytics.investigation_created',
  'analytics.investigation_updated',
  'analytics.forecast_generated',
  'analytics.forecast_outcome_recorded',
  'analytics.experiment_created',
  'analytics.experiment_status_changed',
  'analytics.experiment_event_recorded',
  'analytics.recommendation_proposed',
  'analytics.recommendation_decided',
  'analytics.recommendation_execution_completed',
  'analytics.recommendation_outcome_recorded',
]);

function normalizeEvent(event: AnalyticsEventEnvelope): Record<string, unknown> {
  if (Object.keys(event.normalizedPayload ?? {}).length > 0) return event.normalizedPayload;
  return {
    ...event.payload,
    eventId: event.eventId,
    streamId: event.streamId,
    sourceId: event.sourceId,
    schemaId: event.schemaId,
    occurredAt: event.occurredAt.toISOString(),
  };
}

async function applyAnalyticsAggregate(manager: EntityManager, event: AnalyticsEventEnvelope): Promise<void> {
  if (!event.streamId) return;
  const stream = await manager.getRepository(AnalyticsStream).findOne({ where: { id: event.streamId, workspaceId: event.workspaceId } as any });
  if (!stream) return;
  const config = stream.config ?? {};
  const configuredMetric = typeof config.metricKey === 'string' && config.metricKey.length > 0 ? config.metricKey : null;
  const payloadMetric = typeof event.payload.metricKey === 'string' && event.payload.metricKey.length > 0 ? event.payload.metricKey : null;
  const metricKey = (configuredMetric ?? payloadMetric ?? 'events').slice(0, 80);
  const dimensionSource = typeof config.dimensionKey === 'string' && config.dimensionKey.length > 0
    ? event.payload[config.dimensionKey]
    : event.payload.dimension;
  const dimensionKey = (dimensionSource === undefined || dimensionSource === null ? 'all' : String(dimensionSource)).slice(0, 180) || 'all';
  const rawValue = event.payload.value ?? event.payload.amount ?? 1;
  let value = '1';
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) value = String(rawValue);
  else if (typeof rawValue === 'string' && /^-?\d+(?:\.\d+)?$/.test(rawValue.trim())) value = rawValue.trim();
  const currency = typeof event.payload.currency === 'string' ? event.payload.currency.slice(0, 8) : '';
  const bucketStart = new Date(event.occurredAt);
  bucketStart.setUTCMinutes(0, 0, 0);
  await manager.query(`
    INSERT INTO analytics_aggregates (id, workspace_id, stream_id, metric_key, dimension_key, bucket_start, value, events_count, currency)
    VALUES (uuid_generate_v4(), $1, $2, $3, $4, $5, $6::numeric, 1, $7)
    ON CONFLICT (workspace_id, stream_id, metric_key, dimension_key, bucket_start, currency)
    DO UPDATE SET value = analytics_aggregates.value + EXCLUDED.value,
      events_count = analytics_aggregates.events_count + 1,
      updated_at = now()
  `, [event.workspaceId, event.streamId, metricKey, dimensionKey, bucketStart, value, currency]);
}

export async function handleAnalyticsIngestionRequested(input: IngestionRequestedInput): Promise<{ ok: true; jobId: string; status: string; alreadyProcessed: boolean; recordsAccepted?: number; recordsRejected?: number }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const jobs = m.getRepository(AnalyticsIngestionJob);
    const job = await jobs.findOne({ where: { id: input.jobId, workspaceId: input.workspaceId } as any });
    if (!job) throw new Error(`Analytics ingestion job not found: ${input.jobId}`);
    if (job.status === AnalyticsIngestionJobStatus.SUCCEEDED || job.status === AnalyticsIngestionJobStatus.FAILED) {
      return { ok: true as const, jobId: job.id, status: job.status, alreadyProcessed: true };
    }
    job.status = AnalyticsIngestionJobStatus.RUNNING;
    job.startedAt = new Date();
    await jobs.save(job);
    try {
      const events = await m.getRepository(AnalyticsEventEnvelope).find({
        where: {
          workspaceId: input.workspaceId,
          status: In([AnalyticsEventStatus.RECEIVED, AnalyticsEventStatus.VALIDATED]),
          ...(job.streamId ? { streamId: job.streamId } : {}),
        } as any,
        order: { occurredAt: 'ASC' },
      });
      let recordsAccepted = 0;
      let recordsRejected = 0;
      for (const event of events) {
        if (event.status === AnalyticsEventStatus.REJECTED) {
          recordsRejected += 1;
          continue;
        }
        event.status = AnalyticsEventStatus.PROCESSED;
        event.processedAt = new Date();
        event.normalizedPayload = normalizeEvent(event);
        await m.getRepository(AnalyticsEventEnvelope).save(event);
        await applyAnalyticsAggregate(m, event);
        recordsAccepted += 1;
        await m.getRepository(OutboxEvent).insert({
          workspaceId: input.workspaceId,
          eventType: 'analytics.event_processed',
          aggregateType: 'analytics_event_envelope',
          aggregateId: event.id,
          payload: { workspaceId: input.workspaceId, eventId: event.id, jobId: job.id, externalEventId: event.eventId },
        } as any);
      }
      job.status = AnalyticsIngestionJobStatus.SUCCEEDED;
      job.finishedAt = new Date();
      job.recordsReceived = events.length;
      job.recordsAccepted = recordsAccepted;
      job.recordsRejected = recordsRejected;
      await jobs.save(job);
      await m.getRepository(AuditLog).insert({
        workspaceId: input.workspaceId,
        actorId: null,
        action: 'analytics.ingestion_completed',
        resourceType: 'analytics_ingestion_job',
        resourceId: job.id,
        metadata: { recordsReceived: events.length, recordsAccepted, recordsRejected } as any,
      } as any);
      await m.getRepository(OutboxEvent).insert({
        workspaceId: input.workspaceId,
        eventType: 'analytics.ingestion_completed',
        aggregateType: 'analytics_ingestion_job',
        aggregateId: job.id,
        payload: { workspaceId: input.workspaceId, jobId: job.id, recordsReceived: events.length, recordsAccepted, recordsRejected },
      } as any);
      return { ok: true as const, jobId: job.id, status: job.status, alreadyProcessed: false, recordsAccepted, recordsRejected };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      job.status = AnalyticsIngestionJobStatus.FAILED;
      job.finishedAt = new Date();
      job.errorMessage = message;
      await jobs.save(job);
      await m.getRepository(AnalyticsIngestionError).insert({
        workspaceId: input.workspaceId, jobId: job.id, eventKey: `job:${job.id}`,
        message, payload: {}, metadata: {},
      });
      throw error;
    }
  });
}

export async function handleAnalyticsEventReceived(input: EventReceivedInput): Promise<{ ok: true; eventId: string; status: string; alreadyProcessed: boolean; outcome: 'processed' | 'already_processed' | 'rejected' }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repository = m.getRepository(AnalyticsEventEnvelope);
    const event = await repository.findOne({ where: { id: input.eventId, workspaceId: input.workspaceId } as any });
    if (!event) throw new Error(`Analytics event not found: ${input.eventId}`);
    if (event.status === AnalyticsEventStatus.PROCESSED) {
      return { ok: true as const, eventId: event.id, status: event.status, alreadyProcessed: true, outcome: 'already_processed' as const };
    }
    if (event.status === AnalyticsEventStatus.REJECTED) {
      return { ok: true as const, eventId: event.id, status: event.status, alreadyProcessed: false, outcome: 'rejected' as const };
    }
    event.status = AnalyticsEventStatus.PROCESSED;
    event.processedAt = new Date();
    event.normalizedPayload = normalizeEvent(event);
    const saved = await repository.save(event);
    await applyAnalyticsAggregate(m, saved);
    await m.getRepository(AuditLog).insert({
      workspaceId: input.workspaceId,
      actorId: null,
      action: 'analytics.event_processed',
      resourceType: 'analytics_event_envelope',
      resourceId: saved.id,
      metadata: { eventId: saved.eventId, streamId: saved.streamId } as any,
    } as any);
    await m.getRepository(OutboxEvent).insert({
      workspaceId: input.workspaceId,
      eventType: 'analytics.event_processed',
      aggregateType: 'analytics_event_envelope',
      aggregateId: saved.id,
      payload: { workspaceId: input.workspaceId, eventId: saved.id, externalEventId: saved.eventId },
    } as any);
    return { ok: true as const, eventId: saved.id, status: saved.status, alreadyProcessed: false, outcome: 'processed' as const };
  });
}

export async function handleAnalyticsExternalReportRequested(input: ExternalReportRequestedInput): Promise<{ ok: true; runId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repository = m.getRepository(AnalyticsExternalReportRun);
    const run = await repository.findOne({ where: { id: input.runId, workspaceId: input.workspaceId } as any });
    if (!run) throw new Error(`Analytics external report run not found: ${input.runId}`);
    const terminal = [
      AnalyticsExternalReportRunStatus.SUCCEEDED,
      AnalyticsExternalReportRunStatus.FAILED,
      AnalyticsExternalReportRunStatus.ADAPTER_PENDING,
    ];
    if (terminal.includes(run.status)) return { ok: true as const, runId: run.id, status: run.status, alreadyProcessed: true };
    run.status = AnalyticsExternalReportRunStatus.RUNNING;
    run.startedAt = new Date();
    await repository.save(run);
    try {
      run.status = AnalyticsExternalReportRunStatus.ADAPTER_PENDING;
      run.finishedAt = new Date();
      run.payload = { adapter: 'pending', reason: 'No external provider adapter configured' };
      const saved = await repository.save(run);
      await m.getRepository(AuditLog).insert({
        workspaceId: input.workspaceId,
        actorId: null,
        action: 'analytics.external_report_completed',
        resourceType: 'analytics_external_report_run',
        resourceId: saved.id,
        metadata: { providerKey: saved.providerKey, feedKind: saved.feedKind, status: saved.status } as any,
      } as any);
      await m.getRepository(OutboxEvent).insert({
        workspaceId: input.workspaceId,
        eventType: 'analytics.external_report_completed',
        aggregateType: 'analytics_external_report_run',
        aggregateId: saved.id,
        payload: { workspaceId: input.workspaceId, runId: saved.id, status: saved.status },
      } as any);
      return { ok: true as const, runId: saved.id, status: saved.status, alreadyProcessed: false };
    } catch (error) {
      run.status = AnalyticsExternalReportRunStatus.FAILED;
      run.finishedAt = new Date();
      run.errorMessage = error instanceof Error ? error.message : String(error);
      await repository.save(run);
      throw error;
    }
  });
}

export async function handleAnalyticsRecommendationExecutionRequested(input: RecommendationExecutionRequestedInput): Promise<{ ok: true; executionId: string; recommendationId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const executions = m.getRepository(AnalyticsRecommendationExecution);
    const execution = await executions.findOne({ where: { id: input.executionId, workspaceId: input.workspaceId } as any });
    if (!execution) throw new Error(`Analytics recommendation execution not found: ${input.executionId}`);
    if (execution.status === RecommendationExecutionStatus.SUCCEEDED || execution.status === RecommendationExecutionStatus.FAILED) {
      return { ok: true as const, executionId: execution.id, recommendationId: execution.recommendationId, status: execution.status, alreadyProcessed: true };
    }
    execution.status = RecommendationExecutionStatus.RUNNING;
    execution.startedAt = new Date();
    await executions.save(execution);
    try {
      execution.status = RecommendationExecutionStatus.SUCCEEDED;
      execution.finishedAt = new Date();
      execution.outcome = { status: 'executed', note: 'Human-approved recommendation action recorded' };
      const saved = await executions.save(execution);
      const recommendation = await m.getRepository(AnalyticsRecommendation).findOne({ where: { id: saved.recommendationId, workspaceId: input.workspaceId } as any });
      if (recommendation) {
        recommendation.status = RecommendationStatus.EXECUTED;
        recommendation.executionStatus = RecommendationExecutionStatus.SUCCEEDED;
        recommendation.executedAt = saved.finishedAt;
        await m.getRepository(AnalyticsRecommendation).save(recommendation);
      }
      await m.getRepository(AuditLog).insert({
        workspaceId: input.workspaceId, actorId: saved.requestedBy,
        action: 'analytics.recommendation_execution_completed',
        resourceType: 'analytics_recommendation_execution', resourceId: saved.id,
        metadata: { recommendationId: saved.recommendationId } as any,
      } as any);
      await m.getRepository(OutboxEvent).insert({
        workspaceId: input.workspaceId, eventType: 'analytics.recommendation_execution_completed',
        aggregateType: 'analytics_recommendation_execution', aggregateId: saved.id,
        payload: { workspaceId: input.workspaceId, executionId: saved.id, recommendationId: saved.recommendationId },
      } as any);
      return { ok: true as const, executionId: saved.id, recommendationId: saved.recommendationId, status: saved.status, alreadyProcessed: false };
    } catch (error) {
      execution.status = RecommendationExecutionStatus.FAILED;
      execution.finishedAt = new Date();
      execution.errorMessage = error instanceof Error ? error.message : String(error);
      await executions.save(execution);
      throw error;
    }
  });
}

export type AnalyticsDispatchInput = {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
};

export type AnalyticsDispatchResult = {
  ok: true;
  outcome: 'processed' | 'already_processed' | 'acknowledged' | 'rejected';
  eventType: string;
  eventId?: string;
  jobId?: string;
  runId?: string;
  executionId?: string;
  recommendationId?: string;
  status?: string;
};

export async function handleAnalyticsOutboxEvent(input: AnalyticsDispatchInput): Promise<AnalyticsDispatchResult> {
  const payload = input.payload ?? {};
  if (input.eventType === 'analytics.ingestion_requested') {
    const jobId = typeof payload.jobId === 'string' ? payload.jobId : input.aggregateId;
    const result = await handleAnalyticsIngestionRequested({ workspaceId: input.workspaceId, jobId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      jobId: result.jobId,
      status: result.status,
    };
  }
  if (input.eventType === 'analytics.event_received') {
    const eventId = typeof payload.eventId === 'string' ? payload.eventId : input.aggregateId;
    const result = await handleAnalyticsEventReceived({ workspaceId: input.workspaceId, eventId });
    return {
      ok: true,
      outcome: result.outcome,
      eventType: input.eventType,
      eventId: result.eventId,
      status: result.status,
    };
  }
  if (input.eventType === 'analytics.external_report_requested') {
    const runId = typeof payload.runId === 'string' ? payload.runId : input.aggregateId;
    const result = await handleAnalyticsExternalReportRequested({ workspaceId: input.workspaceId, runId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      runId: result.runId,
      status: result.status,
    };
  }
  if (input.eventType === 'analytics.recommendation_execution_requested') {
    const executionId = typeof payload.executionId === 'string' ? payload.executionId : input.aggregateId;
    const result = await handleAnalyticsRecommendationExecutionRequested({ workspaceId: input.workspaceId, executionId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      executionId: result.executionId,
      recommendationId: result.recommendationId,
      status: result.status,
    };
  }
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged', eventType: input.eventType };
  }
  throw new Error(`Unsupported analytics outbox event: ${input.eventType}`);
}
