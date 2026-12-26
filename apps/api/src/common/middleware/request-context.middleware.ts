import { randomUUID } from 'node:crypto';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

export type RequestWithId = Request & { requestId?: string; traceId?: string; parentSpanId?: string };

const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const CORRELATION_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

export function parseTraceparent(value: string | undefined): string | null {
  if (!value) return null;
  const match = TRACEPARENT_PATTERN.exec(value.trim().toLowerCase());
  if (!match) return null;
  if (match[1] === '0'.repeat(32) || match[2] === '0'.repeat(16)) return null;
  return match[1];
}

function sanitizeCorrelation(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim().slice(0, 128);
  return trimmed && CORRELATION_PATTERN.test(trimmed) ? trimmed : null;
}

export function parseTraceparentSpanId(value: string | undefined): string | null {
  if (!value) return null;
  const match = TRACEPARENT_PATTERN.exec(value.trim().toLowerCase());
  if (!match || match[1] === '0'.repeat(32) || match[2] === '0'.repeat(16)) return null;
  return match[2];
}

export class RequestContextMiddleware implements NestMiddleware {
  use(req: RequestWithId, res: Response, next: NextFunction) {
    const incoming = sanitizeCorrelation(req.header('x-request-id') ?? req.header('x-correlation-id'));
    const requestId = incoming ?? randomUUID();
    const traceparent = req.header('traceparent');
    const traceId = parseTraceparent(traceparent) ?? undefined;
    req.requestId = requestId;
    req.traceId = traceId;
    req.parentSpanId = parseTraceparentSpanId(traceparent) ?? undefined;
    res.setHeader('x-request-id', requestId);
    if (traceId) res.setHeader('x-trace-id', traceId);
    next();
  }
}
