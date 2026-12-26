import 'reflect-metadata';
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { getApiEnv } from './config/env';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import { MetricsMiddleware } from './common/middleware/metrics.middleware';
import { TraceExportMiddleware } from './common/tracing/trace-export.middleware';
import { RateLimitMiddleware } from './common/middleware/rate-limit.middleware';
import { InMemoryRateLimitStore } from './common/middleware/rate-limit.store';
import { RedisRateLimitStore } from './common/middleware/redis-rate-limit.store';
import type { RateLimitStore } from './common/middleware/rate-limit.store';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { registerApiShutdown } from './common/shutdown';
import { registerReadinessCheck } from './modules/health/readiness';

async function bootstrap() {
  const env = getApiEnv();
  const app = await NestFactory.create(AppModule);
  if (env.trustProxy) {
    (app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void }).set?.('trust proxy', 1);
  }
  app.enableCors({
    origin: env.corsOrigins.length > 0 ? env.corsOrigins : env.nodeEnv !== 'production',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Workspace-Id', 'X-Request-Id', 'X-Correlation-Id', 'traceparent', 'Idempotency-Key'],
    exposedHeaders: [
      'x-request-id',
      'x-trace-id',
      'x-idempotent-replay',
      'x-total-count',
      'x-limit',
      'x-offset',
      'x-has-more',
      'x-next-offset',
    ],
    maxAge: 86400,
  });
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('cross-origin-opener-policy', 'same-origin');
    res.setHeader('cross-origin-resource-policy', 'same-site');
    if (env.nodeEnv === 'production') res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.setGlobalPrefix('api/v1');
  app.use(new MetricsMiddleware().use.bind(new MetricsMiddleware()));
  app.use(new RequestContextMiddleware().use.bind(new RequestContextMiddleware()));
  app.use(new TraceExportMiddleware().use.bind(new TraceExportMiddleware()));
  const rateLimitStore: RateLimitStore = env.rateLimitBackend === 'redis'
    ? new RedisRateLimitStore(env.redisUrl)
    : new InMemoryRateLimitStore();
  if (rateLimitStore.ping) registerReadinessCheck(() => rateLimitStore.ping!());
  const rateLimitMiddleware = new RateLimitMiddleware(rateLimitStore);
  app.use(rateLimitMiddleware.use.bind(rateLimitMiddleware));
  app.use(new RequestLoggerMiddleware().use.bind(new RequestLoggerMiddleware()));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidUnknownValues: true,
    }),
  );
  await app.listen(env.port);
  registerApiShutdown(app, rateLimitStore);
  // eslint-disable-next-line no-console
  console.log(`ADVERSE API listening on ${env.port}`);
}

void bootstrap();
