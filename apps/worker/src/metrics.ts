import { createServer, type Server } from 'node:http';
import type { Queue } from 'bullmq';
import { AppDataSource } from '@adverse/database';

export type QueueMetricsSource = Pick<Queue, 'getJobCounts' | 'getJobs'>;

export interface WorkerMetrics {
  oldestPendingOutboxAgeSeconds: number;
  deadLetterTotal: number;
  dbUp: number;
  dbProbeDurationSeconds: number;
  queueUp: Record<string, number>;
  queueWaitingJobs: Record<string, number>;
  queueOldestWaitingAgeSeconds: Record<string, number>;
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

async function collectQueueMetrics(queues?: Record<string, QueueMetricsSource>): Promise<Pick<WorkerMetrics, 'queueUp' | 'queueWaitingJobs' | 'queueOldestWaitingAgeSeconds'>> {
  const queueUp: Record<string, number> = {};
  const queueWaitingJobs: Record<string, number> = {};
  const queueOldestWaitingAgeSeconds: Record<string, number> = {};
  for (const name of Object.keys(queues ?? {}).sort()) {
    const queue = (queues ?? {})[name];
    try {
      const counts = await queue.getJobCounts('waiting', 'delayed');
      const waiting = Math.max(0, Number(counts.waiting ?? 0) + Number(counts.delayed ?? 0));
      const jobs = await queue.getJobs(['waiting', 'delayed'], 0, 0, true);
      const timestamps = jobs
        .map((job) => job.timestamp)
        .filter((timestamp): timestamp is number => typeof timestamp === 'number' && Number.isFinite(timestamp));
      const oldest = timestamps.length ? Math.max(0, (Date.now() - Math.min(...timestamps)) / 1000) : 0;
      queueUp[name] = 1;
      queueWaitingJobs[name] = waiting;
      queueOldestWaitingAgeSeconds[name] = oldest;
    } catch {
      queueUp[name] = 0;
      queueWaitingJobs[name] = 0;
      queueOldestWaitingAgeSeconds[name] = 0;
    }
  }
  return { queueUp, queueWaitingJobs, queueOldestWaitingAgeSeconds };
}

export async function collectWorkerMetrics(queues?: Record<string, QueueMetricsSource>): Promise<WorkerMetrics> {
  const started = Date.now();
  let oldestPendingOutboxAgeSeconds = 0;
  let deadLetterTotal = 0;
  let dbUp = 0;
  try {
    const rows = await AppDataSource.query<Array<{ oldest_age_seconds: string | number | null; dead_letter_total: string | number }>>(
      `SELECT
         COALESCE(EXTRACT(EPOCH FROM (now() - MIN(published_at))), 0) AS oldest_age_seconds,
         (SELECT COUNT(*) FROM outbox_events WHERE dead_lettered_at IS NOT NULL)::text AS dead_letter_total
       FROM outbox_events
       WHERE published_at IS NOT NULL AND processed_at IS NULL AND dead_lettered_at IS NULL`,
    );
    oldestPendingOutboxAgeSeconds = Math.max(0, Number(rows[0]?.oldest_age_seconds ?? 0));
    deadLetterTotal = Math.max(0, Number(rows[0]?.dead_letter_total ?? 0));
    dbUp = 1;
  } catch {
    dbUp = 0;
  }
  const dbProbeDurationSeconds = Math.max(0, (Date.now() - started) / 1000);
  let queueMetrics: Pick<WorkerMetrics, 'queueUp' | 'queueWaitingJobs' | 'queueOldestWaitingAgeSeconds'> = {
    queueUp: {},
    queueWaitingJobs: {},
    queueOldestWaitingAgeSeconds: {},
  };
  try {
    queueMetrics = await collectQueueMetrics(queues);
  } catch {
    queueMetrics = {
      queueUp: Object.fromEntries(Object.keys(queues ?? {}).map((name) => [name, 0])),
      queueWaitingJobs: {},
      queueOldestWaitingAgeSeconds: {},
    };
  }
  return {
    oldestPendingOutboxAgeSeconds,
    deadLetterTotal,
    dbUp,
    dbProbeDurationSeconds,
    ...queueMetrics,
  };
}

function renderQueueGauge(lines: string[], name: string, help: string, values: Record<string, number>): void {
  lines.push(`# HELP ${name} ${help}`);
  lines.push(`# TYPE ${name} gauge`);
  for (const [queue, value] of Object.entries(values).sort(([left], [right]) => left.localeCompare(right))) {
    lines.push(`${name}{queue="${escapeLabelValue(queue)}"} ${value}`);
  }
}

export function renderWorkerMetrics(metrics: WorkerMetrics): string {
  const lines = [
    '# HELP adverse_db_up Database probe health for the worker.',
    '# TYPE adverse_db_up gauge',
    `adverse_db_up ${metrics.dbUp}`,
    '# HELP adverse_db_query_duration_seconds Duration of the worker database probe in seconds.',
    '# TYPE adverse_db_query_duration_seconds gauge',
    `adverse_db_query_duration_seconds ${metrics.dbProbeDurationSeconds}`,
    '# HELP adverse_outbox_oldest_pending_age_seconds Age of the oldest queued outbox event in seconds.',
    '# TYPE adverse_outbox_oldest_pending_age_seconds gauge',
    `adverse_outbox_oldest_pending_age_seconds ${metrics.oldestPendingOutboxAgeSeconds}`,
    '# HELP adverse_dead_letter_total Total dead-lettered outbox events.',
    '# TYPE adverse_dead_letter_total gauge',
    `adverse_dead_letter_total ${metrics.deadLetterTotal}`,
  ];
  renderQueueGauge(lines, 'adverse_queue_up', 'BullMQ queue metrics collection health.', metrics.queueUp);
  renderQueueGauge(lines, 'adverse_queue_waiting_jobs', 'Number of waiting and delayed BullMQ jobs.', metrics.queueWaitingJobs);
  renderQueueGauge(lines, 'adverse_queue_oldest_waiting_age_seconds', 'Age of the oldest waiting or delayed BullMQ job in seconds.', metrics.queueOldestWaitingAgeSeconds);
  return `${lines.join('\n')}\n`;
}

export function createWorkerMetricsServer(queues?: Record<string, QueueMetricsSource>): Server {
  return createServer(async (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/health/live') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('ok');
      return;
    }
    if (path === '/health/ready') {
      try {
        const metrics = await collectWorkerMetrics(queues);
        if (metrics.dbUp !== 1) throw new Error('database unavailable');
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('ready');
      } catch (error) {
        console.error('[health/ready]', error);
        res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('not ready');
      }
      return;
    }
    if (path !== '/metrics') {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    try {
      const metrics = await collectWorkerMetrics(queues);
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
      res.end(renderWorkerMetrics(metrics));
    } catch (error) {
      console.error('[metrics]', error);
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('metrics unavailable');
    }
  });
}
