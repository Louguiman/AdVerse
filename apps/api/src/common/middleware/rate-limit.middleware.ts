import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getApiEnv } from '../../config/env';

type Bucket = { count: number; resetAt: number };

export class RateLimitMiddleware implements NestMiddleware {
  private readonly buckets = new Map<string, Bucket>();

  use(req: Request, res: Response, next: NextFunction) {
    const env = getApiEnv();
    const windowMs = env.rateLimitWindowMs;
    const path = req.originalUrl ?? req.url;
    if (path.startsWith('/api/v1/health') || path.startsWith('/api/v1/metrics')) {
      next();
      return;
    }
    const isAuth = path.startsWith('/api/v1/auth/');
    const limit = isAuth ? env.authRateLimitMax : env.rateLimitMax;
    const forwarded = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0]?.trim() : '';
    const ip = forwarded || req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${isAuth ? 'auth' : 'api'}:${ip}`;
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      this.setHeaders(res, limit, limit - 1, now + windowMs);
      this.prune(now);
      next();
      return;
    }
    bucket.count += 1;
    const remaining = Math.max(0, limit - bucket.count);
    this.setHeaders(res, limit, remaining, bucket.resetAt);
    if (bucket.count > limit) {
      res.setHeader('retry-after', Math.ceil((bucket.resetAt - now) / 1000));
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
  }

  private setHeaders(res: Response, limit: number, remaining: number, resetAt: number) {
    res.setHeader('x-ratelimit-limit', String(limit));
    res.setHeader('x-ratelimit-remaining', String(remaining));
    res.setHeader('x-ratelimit-reset', String(Math.ceil(resetAt / 1000)));
  }

  private prune(now: number) {
    if (this.buckets.size < 5000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }
}
