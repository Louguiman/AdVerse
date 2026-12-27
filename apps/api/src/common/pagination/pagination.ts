import { BadRequestException } from '@nestjs/common';
import type { FindManyOptions, FindOptionsOrder } from 'typeorm';
import type { Response } from 'express';
import type { PaginationQueryDto } from './pagination.dto';

export type SortDirection = 'ASC' | 'DESC';

export interface ResolvedPagination {
  limit: number;
  offset: number;
  sort: string;
  order: SortDirection;
}

export function resolvePagination(
  query: PaginationQueryDto,
  options: {
    allowedSort: Record<string, string>;
    defaultSort: string;
    defaultOrder?: 'asc' | 'desc';
    maxLimit?: number;
  },
): ResolvedPagination {
  const sortKey = query.sort ?? options.defaultSort;
  if (!Object.prototype.hasOwnProperty.call(options.allowedSort, sortKey)) {
    throw new BadRequestException(`Invalid sort field: ${sortKey}`);
  }
  const maxLimit = options.maxLimit ?? 100;
  const limit = Math.min(query.limit ?? 50, maxLimit);
  const order = (query.order ?? options.defaultOrder ?? 'desc').toUpperCase() as SortDirection;
  return {
    limit,
    offset: query.offset ?? 0,
    sort: options.allowedSort[sortKey],
    order,
  };
}

export function findOptionsForPagination<T>(pagination: ResolvedPagination): FindManyOptions<T> {
  const order = {
    [pagination.sort]: pagination.order,
    id: 'ASC',
  } as unknown as FindOptionsOrder<T>;
  return {
    take: pagination.limit,
    skip: pagination.offset,
    order,
  };
}

export function setPaginationHeaders(res: Response, total: number, pagination: ResolvedPagination): void {
  const hasMore = pagination.offset + pagination.limit < total;
  res.setHeader('x-total-count', String(total));
  res.setHeader('x-limit', String(pagination.limit));
  res.setHeader('x-offset', String(pagination.offset));
  res.setHeader('x-has-more', String(hasMore));
  if (hasMore) res.setHeader('x-next-offset', String(pagination.offset + pagination.limit));
}
