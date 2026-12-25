import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { createStructuredLogger, logLevelForStatus, type StructuredLogger } from '../logging/structured-logger';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger: StructuredLogger;

  constructor(logger?: StructuredLogger) {
    this.logger = logger ?? createStructuredLogger({ component: 'http' });
  }

  use(req: Request & { requestId?: string; traceId?: string }, res: Response, next: NextFunction) {
    const start = Date.now();
    res.on('finish', () => {
      this.logger.log(logLevelForStatus(res.statusCode), 'http_request', {
        requestId: req.requestId ?? null,
        traceId: req.traceId ?? null,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  }
}
