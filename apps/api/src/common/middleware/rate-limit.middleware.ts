import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getApiEnv } from '../../config/env';
import { InMemoryRateLimitStore } from './rate-limit.store';
import type { RateLimitStore } from './rate-limit.store';

export class RateLimitMiddleware implements NestMiddleware {
  constructor(private readonly store: RateLimitStore = new InMemoryRateLimitStore()) {}

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    const env = getApiEnv();
    const windowMs = env.rateLimitWindowMs;
    const path = req.originalUrl ?? req.url;
    if (path.startsWith('/api/v1/health') || path.startsWith('/api/v1/metrics')) {
      next();
      return;
    }
    const isAuth = path.startsWith('/api/v1/auth/');
    const limit = isAuth ? env.authRateLimitMax : env.rateLimitMax;
    const forwarded = env.trustProxy && typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
      : '';
    const ip = forwarded || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${isAuth ? 'auth' : 'api'}:${ip}`;
    try {
      const decision = await this.store.take(key, windowMs);
      const remaining = Math.max(0, limit - decision.count);
      this.setHeaders(res, limit, remaining, decision.resetAt);
      if (decision.count > limit) {
        res.setHeader('retry-after', Math.max(1, Math.ceil((decision.resetAt - Date.now()) / 1000)));
        res.status(429).json({
          statusCode: 429,
          error: 'Too Many Requests',
          message: 'Rate limit exceeded',
          path: req.originalUrl,
          requestId: (req as Request & { requestId?: string }).requestId ?? null,
        });
        return;
      }
      next();
    } catch {
      res.setHeader('retry-after', '1');
      res.status(503).json({
        statusCode: 503,
        error: 'Service Unavailable',
        message: 'Rate limit store unavailable',
        path: req.originalUrl,
        requestId: (req as Request & { requestId?: string }).requestId ?? null,
      });
    }
  }

  private setHeaders(res: Response, limit: number, remaining: number, resetAt: number) {
    res.setHeader('x-ratelimit-limit', String(limit));
    res.setHeader('x-ratelimit-remaining', String(remaining));
    res.setHeader('x-ratelimit-reset', String(Math.ceil(resetAt / 1000)));
  }
}
