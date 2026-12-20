import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  AppDataSource,
  AnalyticsEventEnvelope,
  AnalyticsEventStatus,
  AnalyticsConnection,
  AnalyticsExternalReportRun,
  AnalyticsExternalReportRunStatus,
  AnalyticsIngestionJob,
  AnalyticsIngestionJobStatus,
  AnalyticsRecommendation,
  AnalyticsRecommendationExecution,
  AnalyticsSchema,
  AnalyticsSchemaStatus,
  AnalyticsSource,
  AnalyticsSourceKind,
  AnalyticsSourceStatus,
  AnalyticsStream,
  AnalyticsStreamStatus,
  RecommendationActionType,
  RecommendationExecutionStatus,
  RecommendationStatus,
  withWorkspaceContext,
} from '@adverse/database';
import { handleAnalyticsOutboxEvent } from './analytics';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(`INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`, [workspaceId, `Analytics ${slug}`, slug]);
  return workspaceId;
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`an-${randomUUID().slice(0, 8)}`);
  try {
    const sourceId = randomUUID();
    const streamId = randomUUID();
    const schemaId = randomUUID();
    const directEventId = randomUUID();
    const batchedEventId = randomUUID();
    const jobId = randomUUID();
    const connectionId = randomUUID();
    const externalRunId = randomUUID();
    const recommendationId = randomUUID();
    const executionId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(AnalyticsSource).insert({
        id: sourceId, workspaceId, key: `source-${sourceId.slice(0, 8)}`, name: 'Spec Source',
        kind: AnalyticsSourceKind.WEB, status: AnalyticsSourceStatus.ACTIVE,
        config: {}, secretRef: null, metadata: {}, createdBy: null, deletedAt: null,
      } as any);
      await m.getRepository(AnalyticsConnection).insert({
        id: connectionId, workspaceId, sourceId, key: `connection-${connectionId.slice(0, 8)}`,
        status: AnalyticsSourceStatus.ACTIVE, config: {}, secretRef: null, lastConnectedAt: null,
        metadata: {}, createdBy: null, deletedAt: null,
      } as any);
      await m.getRepository(AnalyticsStream).insert({
        id: streamId, workspaceId, sourceId, key: `stream-${streamId.slice(0, 8)}`, name: 'Spec Stream',
        eventType: 'page.view', status: AnalyticsStreamStatus.ACTIVE,
        config: { metricKey: 'page_views', dimensionKey: 'path' }, metadata: {}, createdBy: null, deletedAt: null,
      } as any);
      await m.getRepository(AnalyticsSchema).insert({
        id: schemaId, workspaceId, streamId, version: 1, jsonSchema: { type: 'object' },
        status: AnalyticsSchemaStatus.ACTIVE, metadata: {}, activatedAt: new Date(),
      } as any);
      for (const [id, eventId, status] of [
        [directEventId, 'evt-direct', AnalyticsEventStatus.RECEIVED],
        [batchedEventId, 'evt-batched', AnalyticsEventStatus.VALIDATED],
      ] as const) {
        await m.getRepository(AnalyticsEventEnvelope).insert({
          id, workspaceId, eventId, sourceId, streamId, schemaId, assetId: null,
          dedupeKey: eventId, occurredAt: new Date(), receivedAt: new Date(),
          consentRequired: true, consentGranted: true, payload: { path: '/spec' },
          normalizedPayload: {}, status, errorMessage: null, processedAt: null, metadata: {},
        } as any);
      }
      await m.getRepository(AnalyticsIngestionJob).insert({
        id: jobId, workspaceId, sourceId, streamId, idempotencyKey: `job-${jobId.slice(0, 8)}`,
        status: AnalyticsIngestionJobStatus.REQUESTED, requestedAt: new Date(),
        startedAt: null, finishedAt: null, recordsReceived: 0, recordsAccepted: 0,
        recordsRejected: 0, errorMessage: null, metadata: {}, createdBy: null,
      } as any);
      await m.getRepository(AnalyticsExternalReportRun).insert({
        id: externalRunId, workspaceId, connectionId, providerKey: 'mock-search',
        feedKind: 'search', windowStart: new Date(Date.now() - 60000), windowEnd: new Date(),
        status: AnalyticsExternalReportRunStatus.REQUESTED, recordsCount: 0,
        payload: {}, errorMessage: null, requestedAt: new Date(), startedAt: null, finishedAt: null,
      } as any);
      await m.getRepository(AnalyticsRecommendation).insert({
        id: recommendationId, workspaceId, key: `rec-${recommendationId.slice(0, 8)}`,
        actionType: RecommendationActionType.CONTENT_UPDATE, status: RecommendationStatus.APPROVED,
        title: 'Review campaign', rationale: 'Evidence-backed', evidence: { source: 'spec' },
        confidence: '0.8000', relatedInsightId: null, relatedExperimentId: null,
        requestedBy: null, approvedBy: null, approvedAt: new Date(), rejectedAt: null,
        executionStatus: RecommendationExecutionStatus.PENDING, executedAt: null, metadata: {}, deletedAt: null,
      } as any);
      await m.getRepository(AnalyticsRecommendationExecution).insert({
        id: executionId, workspaceId, recommendationId, idempotencyKey: `execution-${executionId.slice(0, 8)}`,
        status: RecommendationExecutionStatus.PENDING, requestedBy: null,
        payload: { actionType: 'content_update' }, outcome: {},
        errorMessage: null, startedAt: null, finishedAt: null,
      } as any);
    });

    const direct = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.event_received', workspaceId, aggregateId: directEventId,
      payload: { workspaceId, eventId: directEventId },
    });
    assert.equal(direct.outcome, 'processed');
    const directAgain = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.event_received', workspaceId, aggregateId: directEventId,
      payload: { workspaceId, eventId: directEventId },
    });
    assert.equal(directAgain.outcome, 'already_processed');

    const job = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.ingestion_requested', workspaceId, aggregateId: jobId,
      payload: { workspaceId, jobId },
    });
    assert.equal(job.outcome, 'processed');
    assert.equal(job.status, 'succeeded');
    const jobAgain = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.ingestion_requested', workspaceId, aggregateId: jobId,
      payload: { workspaceId, jobId },
    });
    assert.equal(jobAgain.outcome, 'already_processed');

    const rows = await AppDataSource.query(
      `SELECT id, status, normalized_payload FROM analytics_event_envelopes WHERE workspace_id=$1 ORDER BY event_id`,
      [workspaceId],
    ) as Array<{ id: string; status: string; normalized_payload: Record<string, unknown> }>;
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.status === 'processed'));
    assert.equal(rows.find((row) => row.id === directEventId)?.normalized_payload.eventId, 'evt-direct');
    assert.equal(rows.find((row) => row.id === batchedEventId)?.normalized_payload.eventId, 'evt-batched');

    const jobRow = (await AppDataSource.query(`SELECT status, records_received, records_accepted FROM analytics_ingestion_jobs WHERE id=$1`, [jobId]))[0] as { status: string; records_received: number; records_accepted: number };
    assert.equal(jobRow.status, 'succeeded');
    assert.equal(jobRow.records_received, 1);
    assert.equal(jobRow.records_accepted, 1);

    const aggregateRows = await AppDataSource.query(`SELECT metric_key, dimension_key, events_count, value::text AS value FROM analytics_aggregates WHERE workspace_id=$1`, [workspaceId]) as Array<{ metric_key: string; dimension_key: string; events_count: number; value: string }>;
    assert.equal(aggregateRows.length, 1);
    assert.equal(aggregateRows[0].metric_key, 'page_views');
    assert.equal(aggregateRows[0].dimension_key, '/spec');
    assert.equal(aggregateRows[0].events_count, 2);
    assert.equal(aggregateRows[0].value, '2.000000');

    const externalReport = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.external_report_requested', workspaceId, aggregateId: externalRunId,
      payload: { workspaceId, runId: externalRunId },
    });
    assert.equal(externalReport.outcome, 'processed');
    assert.equal(externalReport.status, 'adapter_pending');
    const externalReportAgain = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.external_report_requested', workspaceId, aggregateId: externalRunId,
      payload: { workspaceId, runId: externalRunId },
    });
    assert.equal(externalReportAgain.outcome, 'already_processed');
    const externalReportRow = (await AppDataSource.query(`SELECT status, payload FROM analytics_external_report_runs WHERE id=$1`, [externalRunId]))[0] as { status: string; payload: Record<string, unknown> };
    assert.equal(externalReportRow.status, 'adapter_pending');
    assert.equal(externalReportRow.payload.adapter, 'pending');

    const recommendationExec = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.recommendation_execution_requested', workspaceId, aggregateId: executionId,
      payload: { workspaceId, executionId, recommendationId },
    });
    assert.equal(recommendationExec.outcome, 'processed');
    assert.equal(recommendationExec.status, 'succeeded');
    const recommendationExecAgain = await handleAnalyticsOutboxEvent({
      eventType: 'analytics.recommendation_execution_requested', workspaceId, aggregateId: executionId,
      payload: { workspaceId, executionId, recommendationId },
    });
    assert.equal(recommendationExecAgain.outcome, 'already_processed');
    const recommendationRow = (await AppDataSource.query(`SELECT status, execution_status FROM analytics_recommendations WHERE id=$1`, [recommendationId]))[0] as { status: string; execution_status: string };
    assert.equal(recommendationRow.status, 'executed');
    assert.equal(recommendationRow.execution_status, 'succeeded');

    for (const eventType of [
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
    ]) {
      const result = await handleAnalyticsOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }
    await assert.rejects(
      handleAnalyticsOutboxEvent({ eventType: 'analytics.unknown', workspaceId, aggregateId: randomUUID(), payload: {} }),
      /Unsupported analytics outbox event/,
    );
    console.log('analytics worker spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id=$1', [workspaceId]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => { console.error(err); process.exit(1); });
