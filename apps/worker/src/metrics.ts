import { createServer, type Server } from 'node:http';
import { AppDataSource } from '@adverse/database';

export interface WorkerMetrics {
  oldestPendingOutboxAgeSeconds: number;
  deadLetterTotal: number;
}

export async function collectWorkerMetrics(): Promise<WorkerMetrics> {
  const rows = await AppDataSource.query<Array<{ oldest_age_seconds: string | number | null; dead_letter_total: string | number }>>(
    `SELECT
       COALESCE(EXTRACT(EPOCH FROM (now() - MIN(published_at))), 0) AS oldest_age_seconds,
       (SELECT COUNT(*) FROM outbox_events WHERE dead_lettered_at IS NOT NULL)::text AS dead_letter_total
     FROM outbox_events
     WHERE published_at IS NOT NULL AND processed_at IS NULL AND dead_lettered_at IS NULL`,
  );
  return {
    oldestPendingOutboxAgeSeconds: Math.max(0, Number(rows[0]?.oldest_age_seconds ?? 0)),
    deadLetterTotal: Math.max(0, Number(rows[0]?.dead_letter_total ?? 0)),
  };
}

export function renderWorkerMetrics(metrics: WorkerMetrics): string {
  return [
    '# HELP adverse_outbox_oldest_pending_age_seconds Age of the oldest queued outbox event in seconds.',
    '# TYPE adverse_outbox_oldest_pending_age_seconds gauge',
    `adverse_outbox_oldest_pending_age_seconds ${metrics.oldestPendingOutboxAgeSeconds}`,
    '# HELP adverse_dead_letter_total Total dead-lettered outbox events.',
    '# TYPE adverse_dead_letter_total gauge',
    `adverse_dead_letter_total ${metrics.deadLetterTotal}`,
    '',
  ].join('\n');
}

export function createWorkerMetricsServer(): Server {
  return createServer(async (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/health/live') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('ok');
      return;
    }
    if (path === '/health/ready') {
      try {
        await collectWorkerMetrics();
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
      const metrics = await collectWorkerMetrics();
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
      res.end(renderWorkerMetrics(metrics));
    } catch (error) {
      console.error('[metrics]', error);
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('metrics unavailable');
    }
  });
}
