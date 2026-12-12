import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  use(req: Request & { requestId?: string }, res: Response, next: NextFunction) {
    const start = Date.now();
    res.on('finish', () => {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ level: 'info', requestId: req.requestId ?? null, method: req.method, path: req.originalUrl, status: res.statusCode, ms: Date.now() - start }));
    });
    next();
  }
}
