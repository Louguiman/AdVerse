import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { metricsRegistry, normalizeRequestPath } from '../metrics/metrics.registry';

export class MetricsMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();
    res.on('finish', () => {
      const path = normalizeRequestPath(req.originalUrl ?? req.url ?? '/');
      if (path.startsWith('/api/v1/metrics')) return;
      metricsRegistry.recordRequest(req.method, path, res.statusCode, Date.now() - start);
    });
    next();
  }
}
