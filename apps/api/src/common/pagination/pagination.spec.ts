import 'reflect-metadata';
import assert from 'node:assert/strict';
import type { Response } from 'express';
import { BadRequestException } from '@nestjs/common';
import { findOptionsForPagination, resolvePagination, setPaginationHeaders } from './pagination';
import type { PaginationQueryDto } from './pagination.dto';

const allowedSort = { createdAt: 'createdAt', name: 'name' } as const;

function run() {
  const base = resolvePagination({ limit: 10, offset: 20, sort: 'name', order: 'asc' }, {
    allowedSort,
    defaultSort: 'createdAt',
  });
  assert.deepEqual(base, { limit: 10, offset: 20, sort: 'name', order: 'ASC' });
  assert.deepEqual(findOptionsForPagination(base), { take: 10, skip: 20, order: { name: 'ASC', id: 'ASC' } });

  const defaults = resolvePagination({}, { allowedSort, defaultSort: 'createdAt' });
  assert.deepEqual(defaults, { limit: 50, offset: 0, sort: 'createdAt', order: 'DESC' });
  assert.deepEqual(findOptionsForPagination(defaults), { take: 50, skip: 0, order: { createdAt: 'DESC', id: 'ASC' } });

  const capped = resolvePagination({ limit: 999 } as PaginationQueryDto, {
    allowedSort,
    defaultSort: 'createdAt',
    maxLimit: 100,
  });
  assert.equal(capped.limit, 100);

  let invalidSort: unknown;
  try {
    resolvePagination({ sort: 'passwordHash' }, { allowedSort, defaultSort: 'createdAt' });
  } catch (error) {
    invalidSort = error;
  }
  assert.ok(invalidSort instanceof BadRequestException);

  let prototypeSort: unknown;
  try {
    resolvePagination({ sort: '__proto__' }, { allowedSort, defaultSort: 'createdAt' });
  } catch (error) {
    prototypeSort = error;
  }
  assert.ok(prototypeSort instanceof BadRequestException);

  const headers: Record<string, string> = {};
  const res = {
    setHeader: (key: string, value: string) => {
      headers[key] = value;
      return res;
    },
  } as unknown as Response;
  setPaginationHeaders(res, 35, { limit: 10, offset: 20, sort: 'createdAt', order: 'DESC' });
  assert.deepEqual(headers, {
    'x-total-count': '35',
    'x-limit': '10',
    'x-offset': '20',
    'x-has-more': 'true',
    'x-next-offset': '30',
  });

  const lastPage: Record<string, string> = {};
  const lastRes = {
    setHeader: (key: string, value: string) => {
      lastPage[key] = value;
      return lastRes;
    },
  } as unknown as Response;
  setPaginationHeaders(lastRes, 25, { limit: 10, offset: 20, sort: 'createdAt', order: 'DESC' });
  assert.equal(lastPage['x-has-more'], 'false');
  assert.equal('x-next-offset' in lastPage, false);

  console.log('pagination spec: OK');
}

run();
