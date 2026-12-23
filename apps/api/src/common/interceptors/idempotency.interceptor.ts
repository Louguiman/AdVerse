import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  BadRequestException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';
import { withWorkspaceContext } from '@adverse/database';
import { lastValueFrom, of } from 'rxjs';
import type { Request, Response } from 'express';
import { getApiEnv } from '../../config/env';

type IdempotencyRequest = Request & {
  workspaceId?: string;
  route?: { path?: string | string[] };
};

interface IdempotencyRow {
  request_hash: string;
  status_code: number;
  response_body: unknown;
  expires_at: Date | string;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value ?? null;
}

function canonicalQuery(originalUrl: string): string {
  const query = originalUrl.includes('?') ? originalUrl.slice(originalUrl.indexOf('?') + 1) : '';
  return [...new URLSearchParams(query).entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly dataSource: DataSource) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<ReturnType<CallHandler['handle']>> {
    const req = context.switchToHttp().getRequest<IdempotencyRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    if (req.method !== 'POST' || !req.workspaceId) return next.handle();

    const route = `${req.baseUrl ?? ''}${Array.isArray(req.route?.path) ? req.route.path.join('') : req.route?.path ?? req.path}`;
    if (route.includes('/developer/api-keys')) return next.handle();

    const rawKey = req.headers['idempotency-key'];
    const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
    if (!key) return next.handle();
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key)) {
      throw new BadRequestException('Invalid Idempotency-Key header');
    }

    const requestHash = this.hash(req.method, route, canonicalQuery(req.originalUrl), canonicalize(req.body ?? {}));
    const ttlSeconds = getApiEnv().idempotencyTtlSeconds;

    const existing = await withWorkspaceContext(this.dataSource, { workspaceId: req.workspaceId }, async (manager) => {
      await manager.query(`DELETE FROM idempotency_records WHERE key = $1 AND expires_at <= now()`, [key]);
      const rows: IdempotencyRow[] = await manager.query(
        `SELECT request_hash, status_code, response_body, expires_at FROM idempotency_records WHERE key = $1`,
        [key],
      );
      return rows[0] ?? null;
    });

    if (existing) {
      if (existing.request_hash !== requestHash) {
        throw new ConflictException('Idempotency-Key reused with a different request payload');
      }
      res.status(existing.status_code);
      res.setHeader('x-idempotent-replay', 'true');
      return of(existing.response_body ?? null);
    }

    const result = await lastValueFrom(next.handle());
    const responseBody = result === undefined ? null : JSON.parse(JSON.stringify(result));

    try {
      await withWorkspaceContext(this.dataSource, { workspaceId: req.workspaceId }, async (manager) => {
        await manager.query(
          `INSERT INTO idempotency_records (workspace_id, key, method, route, request_hash, status_code, response_body, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now() + ($8 * interval '1 second'))`,
          [
            req.workspaceId,
            key,
            req.method,
            route,
            requestHash,
            res.statusCode,
            responseBody === null ? null : JSON.stringify(responseBody),
            ttlSeconds,
          ],
        );
      });
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      const concurrent = await withWorkspaceContext(this.dataSource, { workspaceId: req.workspaceId }, async (manager) => {
        const rows: IdempotencyRow[] = await manager.query(
          `SELECT request_hash, status_code, response_body, expires_at FROM idempotency_records WHERE key = $1`,
          [key],
        );
        return rows[0] ?? null;
      });
      if (!concurrent || concurrent.request_hash !== requestHash) {
        throw new ConflictException('Idempotency-Key reused with a different request payload');
      }
      res.status(concurrent.status_code);
      res.setHeader('x-idempotent-replay', 'true');
      return of(concurrent.response_body ?? null);
    }

    return of(result);
  }

  private hash(method: string, route: string, query: string, body: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify([method, route, query, body]))
      .digest('hex');
  }
}
