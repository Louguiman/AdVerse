import 'reflect-metadata';
import 'dotenv/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { AppDataSource } from '@adverse/database';
import { handleCollectSignals, handleCompetitorAnalysis, handleEvaluateOpportunity, handleKeywordEnrichment, handleMarketEstimation } from './intelligence/jobs';
import { handleAgentRunRequested } from './agent-runs';
import { handleWorkflowRunRequested } from './workflows';
import { handleMonetizationOutboxEvent } from './monetization';
import { handleAnalyticsOutboxEvent } from './analytics';
import { handleTenantOutboxEvent } from './tenant';
import { handleBillingOutboxEvent } from './billing';
import { handleDeveloperOutboxEvent } from './developer';
import { handleComplianceOutboxEvent } from './compliance';
import { clearOutboxError, recordOutboxFailure } from './outbox-failures';
import { createQueues } from './queues/create';
import { QUEUES, queueForEvent } from './queues/routes';
import { reconcileStuckEvents } from './outbox-reconciler';
import { expireDueApprovals } from './approval-timeout';
import { getWorkerEnv } from './env';
import { createWorkerMetricsServer } from './metrics';
import { createWorkerShutdown } from './shutdown';

type OutboxRow = {
  id: string;
  workspace_id: string | null;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: unknown;
  attempts: number;
};

async function main() {
  const env = getWorkerEnv();
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();

  const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
  const queues = createQueues(connection);

  const metricsServer = createWorkerMetricsServer(queues);
  await new Promise<void>((resolve) => metricsServer.listen(env.metricsPort, '0.0.0.0', resolve));

  const processor = async (job: any) => {
    const data = job.data as { eventId: string; eventType: string; aggregateType: string; aggregateId: string; workspaceId: string | null; payload?: any };
    const { eventType, aggregateType, aggregateId, workspaceId } = data;
    console.log(`[dispatch:${job.queueName}] ${eventType} ${aggregateType}:${aggregateId} ws=${workspaceId ?? '-'}`);

    if (eventType === 'signal.collect_requested') {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      if (p.jobId) {
        if (await isJobCancelled(ws, p.jobId)) {
          console.log(`[dispatch:${eventType}] skipped cancelled job ${p.jobId}`);
          return;
        }
        await markJob(ws, p.jobId, 'running');
      }
      try {
        const res = await handleCollectSignals({
          workspaceId: ws,
          sourceId: p.sourceId,
          provider: p.provider ?? 'mock-search',
          query: p.query,
          marketCode: p.marketCode,
          locale: p.locale,
          limit: p.limit,
          idempotencyKey: p.idempotencyKey ?? data.eventId,
          sourceConfig: p.sourceConfig ?? {},
        });
        if (p.jobId) await markJob(ws, p.jobId, 'succeeded', res);
        console.log('[collect]', res);
        return res;
      } catch (e: any) {
        if (p.jobId) await markJob(ws, p.jobId, 'failed', undefined, e?.message ?? String(e));
        throw e;
      }
    }

    if (eventType === 'opportunity.evaluate_requested') {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      if (p.jobId) {
        if (await isJobCancelled(ws, p.jobId)) {
          console.log(`[dispatch:${eventType}] skipped cancelled job ${p.jobId}`);
          return;
        }
        await markJob(ws, p.jobId, 'running');
      }
      try {
        const res = await handleEvaluateOpportunity({ workspaceId: ws, opportunityId: p.opportunityId ?? aggregateId, modelVersion: p.modelVersion, scoringVersion: p.scoringVersion ?? undefined, idempotencyKey: p.idempotencyKey });
        if (p.jobId) await markJob(ws, p.jobId, 'succeeded', res as any);
        console.log('[evaluate]', res);
        return res;
      } catch (e: any) {
        if (p.jobId) await markJob(ws, p.jobId, 'failed', undefined, e?.message ?? String(e));
        throw e;
      }
    }

    if (eventType === 'keyword.enrich_requested') {
      const p = (data.payload ?? {}) as any; const ws = p.workspaceId ?? workspaceId; if (!ws) throw new Error('workspaceId required');
      if (p.jobId) {
        if (await isJobCancelled(ws, p.jobId)) {
          console.log(`[dispatch:${eventType}] skipped cancelled job ${p.jobId}`);
          return;
        }
        await markJob(ws, p.jobId, 'running');
      }
      try { const res = await handleKeywordEnrichment({ workspaceId: ws, keywordId: p.keywordId ?? aggregateId, idempotencyKey: p.idempotencyKey }); if (p.jobId) await markJob(ws, p.jobId, 'succeeded', res as any); console.log('[enrich]', res); return res; }
      catch (e: any) { if (p.jobId) await markJob(ws, p.jobId, 'failed', undefined, e?.message ?? String(e)); throw e; }
    }

    if (eventType === 'competitor.analyze_requested') {
      const p = (data.payload ?? {}) as any; const ws = p.workspaceId ?? workspaceId; if (!ws) throw new Error('workspaceId required');
      if (p.jobId) {
        if (await isJobCancelled(ws, p.jobId)) {
          console.log(`[dispatch:${eventType}] skipped cancelled job ${p.jobId}`);
          return;
        }
        await markJob(ws, p.jobId, 'running');
      }
      try { const res = await handleCompetitorAnalysis({ workspaceId: ws, opportunityId: p.opportunityId ?? aggregateId, idempotencyKey: p.idempotencyKey }); if (p.jobId) await markJob(ws, p.jobId, 'succeeded', res as any); console.log('[competitors]', res); return res; }
      catch (e: any) { if (p.jobId) await markJob(ws, p.jobId, 'failed', undefined, e?.message ?? String(e)); throw e; }
    }

    if (eventType === 'market.estimate_requested') {
      const p = (data.payload ?? {}) as any; const ws = p.workspaceId ?? workspaceId; if (!ws) throw new Error('workspaceId required');
      if (p.jobId) {
        if (await isJobCancelled(ws, p.jobId)) {
          console.log(`[dispatch:${eventType}] skipped cancelled job ${p.jobId}`);
          return;
        }
        await markJob(ws, p.jobId, 'running');
      }
      try { const res = await handleMarketEstimation({ workspaceId: ws, opportunityId: p.opportunityId ?? aggregateId, idempotencyKey: p.idempotencyKey }); if (p.jobId) await markJob(ws, p.jobId, 'succeeded', res as any); console.log('[estimate]', res); return res; }
      catch (e: any) { if (p.jobId) await markJob(ws, p.jobId, 'failed', undefined, e?.message ?? String(e)); throw e; }
    }

    if (eventType === 'agent.run_requested') {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleAgentRunRequested({ workspaceId: ws, runId: p.runId ?? aggregateId, idempotencyKey: p.idempotencyKey ?? data.eventId });
      console.log('[agent.run]', res);
      return res;
    }

    if (eventType === 'workflow.run_requested') {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleWorkflowRunRequested({ workspaceId: ws, workflowRunId: p.workflowRunId ?? aggregateId });
      console.log('[workflow.run]', res);
      return res;
    }

    if (eventType.startsWith('monetization.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleMonetizationOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[monetization]', res);
      return res;
    }

    if (eventType.startsWith('analytics.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleAnalyticsOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[analytics]', res);
      return res;
    }

    if (eventType.startsWith('tenant.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleTenantOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[tenant]', res);
      return res;
    }

    if (eventType.startsWith('billing.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleBillingOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[billing]', res);
      return res;
    }

    if (eventType.startsWith('developer.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleDeveloperOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[developer]', res);
      return res;
    }

    if (eventType.startsWith('compliance.')) {
      const p = (data.payload ?? {}) as any;
      const ws = p.workspaceId ?? workspaceId;
      if (!ws) throw new Error('workspaceId required');
      const res = await handleComplianceOutboxEvent({ eventType, workspaceId: ws, aggregateId, payload: p });
      console.log('[compliance]', res);
      return res;
    }

    return { ignored: true, eventType };
  };

  const workers = Object.values(QUEUES).map((name) => new Worker(name, processor, { connection, concurrency: env.workerConcurrency }));
  for (const w of workers) {
    w.on('failed', (job, err) => {
      console.error('[dispatch] job failed', job?.queueName, job?.id, err.message);
      if (!job?.id) return;
      const maxAttempts = job.opts?.attempts ?? 1;
      const deadLetter = job.attemptsMade >= maxAttempts;
      const workspaceId = (job.data as { workspaceId?: string | null } | undefined)?.workspaceId ?? null;
      void recordOutboxFailure(workspaceId, job.id, err.message, deadLetter).catch((e) => console.error('[dispatch] failed to record outbox failure', job.id, e));
    });
    w.on('completed', (job) => {
      if (!job?.id) return;
      const workspaceId = (job.data as { workspaceId?: string | null } | undefined)?.workspaceId ?? null;
      void clearOutboxError(workspaceId, job.id).catch(() => undefined);
    });
  }

  let stopping = false;
  const shutdown = createWorkerShutdown({
    metricsServer,
    workers,
    queues: Object.values(queues),
    connection,
    dataSource: AppDataSource,
  });
  const handleSignal = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, shutting down`);
  };
  process.once('SIGTERM', handleSignal);
  process.once('SIGINT', handleSignal);

  console.log('ADVERSE worker started (outbox -> bullmq, multi-queue)');

  const intervalMs = env.outboxPollMs;
  const reconcileMs = env.outboxReconcileMs;
  const staleAfterMs = env.outboxStaleAfterMs;
  const approvalTimeoutMs = env.approvalTimeoutSweepMs;
  const sleepOrStop = async (ms: number) => {
    const step = Math.min(200, ms);
    for (let waited = 0; waited < ms && !stopping; waited += step) {
      await new Promise((r) => setTimeout(r, Math.min(step, ms - waited)));
    }
  };
  let lastReconcileAt = 0;
  let lastApprovalSweepAt = 0;
  try {
    while (!stopping) {
      try {
        const published = await publishBatch(queues);
        if (published === 0) await sleepOrStop(intervalMs);
        if (stopping) break;
        if (Date.now() - lastReconcileAt >= reconcileMs) {
          const result = await reconcileStuckEvents(queues, { staleAfterMs, limit: 50 });
          if (result.scanned > 0) console.log('[outbox] reconciled', result);
          lastReconcileAt = Date.now();
        }
        if (Date.now() - lastApprovalSweepAt >= approvalTimeoutMs) {
          const result = await expireDueApprovals({ limit: 50 });
          if (result.expired > 0) console.log('[approvals] expired', result);
          lastApprovalSweepAt = Date.now();
        }
      } catch (err) {
        console.error('[worker] loop error', err);
        await sleepOrStop(intervalMs);
      }
    }
  } finally {
    await shutdown();
  }
}

async function isJobCancelled(workspaceId: string, jobId: string): Promise<boolean> {
  const rows: Array<Record<string, unknown>> = await AppDataSource.query(
    `SELECT status FROM intelligence_jobs WHERE workspace_id=$1 AND id=$2 LIMIT 1`,
    [workspaceId, jobId],
  );
  return rows[0]?.status === 'cancelled';
}

async function markJob(workspaceId: string, jobId: string, status: 'running'|'succeeded'|'failed', result?: Record<string, unknown>, error?: string) {
  await AppDataSource.query(
    `UPDATE intelligence_jobs SET status=$3,
      attempts = attempts + CASE WHEN $3='running' THEN 1 ELSE 0 END,
      started_at = CASE WHEN $3='running' THEN now() ELSE started_at END,
      finished_at = CASE WHEN $3 IN ('succeeded','failed') THEN now() ELSE finished_at END,
      result = COALESCE($4::jsonb, result),
      error = $5,
      updated_at = now()
     WHERE workspace_id=$1 AND id=$2`,
    [workspaceId, jobId, status, result ? JSON.stringify(result) : null, error ?? null],
  );
}

async function publishBatch(queues: Record<string, Queue>): Promise<number> {
  return AppDataSource.transaction(async (manager) => {
    const rows: OutboxRow[] = await manager.query(`
      SELECT id, workspace_id, event_type, aggregate_type, aggregate_id, payload, attempts
      FROM outbox_events
      WHERE published_at IS NULL AND dead_lettered_at IS NULL
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 25
    `);

    for (const row of rows) {
      const qName = queueForEvent(row.event_type);
      const queue = queues[qName];
      await queue.add(
        row.event_type,
        {
          eventId: row.id,
          workspaceId: row.workspace_id,
          eventType: row.event_type,
          aggregateType: row.aggregate_type,
          aggregateId: row.aggregate_id,
          payload: row.payload,
        },
        { jobId: row.id, removeOnComplete: 1000, removeOnFail: 5000, attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
      );
      await manager.query(
        `UPDATE outbox_events SET published_at = now(), attempts = $2, last_error = NULL WHERE id = $1`,
        [row.id, row.attempts + 1],
      );
    }
    return rows.length;
  });
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
