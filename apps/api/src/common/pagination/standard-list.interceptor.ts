import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { setPaginationHeaders, type SortDirection } from './pagination';

const SORT_FIELD_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

function rawQueryValue(value: unknown): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw : undefined;
}

function compareValues(left: unknown, right: unknown): number {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (left instanceof Date && right instanceof Date) return left.getTime() - right.getTime();
  return String(left).localeCompare(String(right));
}

@Injectable()
export class StandardListInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { query?: Record<string, unknown> }>();
    const res = http.getResponse<Response>();
    if (req.method !== 'GET') return next.handle();
    return next.handle().pipe(
      map((data) => {
        if (!Array.isArray(data) || res.getHeader('x-total-count') !== undefined) return data;
        const query = req.query ?? {};
        const rawLimit = rawQueryValue(query.limit);
        const rawOffset = rawQueryValue(query.offset);
        const rawSort = rawQueryValue(query.sort);
        const rawOrder = rawQueryValue(query.order);
        if (rawLimit === undefined && rawOffset === undefined && rawSort === undefined && rawOrder === undefined) {
          setPaginationHeaders(res, data.length, {
            limit: data.length,
            offset: 0,
            sort: 'createdAt',
            order: 'DESC',
          });
          return data;
        }
        const limit = this.parseInteger(rawLimit, 1, 100, 'limit') ?? 50;
        const offset = this.parseInteger(rawOffset, 0, Number.MAX_SAFE_INTEGER, 'offset') ?? 0;
        if (rawOrder !== undefined && rawOrder !== 'asc' && rawOrder !== 'desc') {
          throw new BadRequestException('order must be asc or desc');
        }
        const order: SortDirection = rawOrder === 'asc' ? 'ASC' : 'DESC';
        if (rawSort !== undefined && !this.collectSortFields(data).includes(rawSort)) {
          throw new BadRequestException(`Invalid sort field: ${rawSort}`);
        }
        const rows = rawSort !== undefined
          ? [...data].sort((left, right) => {
            const direction = order === 'DESC' ? -1 : 1;
            return direction * compareValues(
              left && typeof left === 'object' && Object.prototype.hasOwnProperty.call(left, rawSort)
                ? (left as Record<string, unknown>)[rawSort]
                : undefined,
              right && typeof right === 'object' && Object.prototype.hasOwnProperty.call(right, rawSort)
                ? (right as Record<string, unknown>)[rawSort]
                : undefined,
            );
          })
          : data;
        const pagination = { limit, offset, sort: rawSort ?? 'createdAt', order };
        const paged = rows.slice(offset, offset + limit);
        setPaginationHeaders(res, data.length, pagination);
        return paged;
      }),
    );
  }

  private parseInteger(raw: string | undefined, min: number, max: number, field: string): number | undefined {
    if (raw === undefined) return undefined;
    if (!/^\d+$/.test(raw)) throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new BadRequestException(`${field} must be an integer between ${min} and ${max}`);
    }
    return value;
  }

  private collectSortFields(rows: unknown[]): string[] {
    const fields = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      for (const key of Object.keys(row)) {
        if (SORT_FIELD_PATTERN.test(key) && key.length <= 64) fields.add(key);
      }
    }
    return [...fields];
  }
}
