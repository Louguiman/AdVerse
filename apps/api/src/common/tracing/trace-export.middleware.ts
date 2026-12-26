import { randomBytes } from 'node:crypto';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { getApiEnv } from '../../config/env';
import type { RequestWithId } from '../middleware/request-context.middleware';
import { normalizeRequestPath } from '../metrics/metrics.registry';
import { exportOtlpSpans, traceExportConfig, type SpanRecord } from './otlp-exporter';

export class TraceExportMiddleware implements NestMiddleware {
  use(req: RequestWithId, res: Response, next: NextFunction) {
    const config = traceExportConfig(getApiEnv());
    if (!config.endpoint) {
      next();
      return;
    }
    const startMs = Date.now();
    res.on('finish', () => {
      const path = normalizeRequestPath(req.originalUrl ?? req.url ?? '/');
      if (path.startsWith('/api/v1/metrics')) return;
      const span: SpanRecord = {
        traceId: req.traceId ?? randomBytes(16).toString('hex'),
        spanId: randomBytes(8).toString('hex'),
        parentSpanId: req.parentSpanId,
        name: `${req.method} ${path}`,
        startMs,
        endMs: Date.now(),
        statusCode: res.statusCode >= 500 ? 'ERROR' : 'OK',
        attributes: {
          'http.method': req.method,
          'http.route': path,
          'http.status_code': res.statusCode,
          'http.request_id': req.requestId ?? '',
        },
      };
      void exportOtlpSpans([span], config);
    });
    next();
  }
}
