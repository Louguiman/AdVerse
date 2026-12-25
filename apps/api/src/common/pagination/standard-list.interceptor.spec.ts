import 'reflect-metadata';
import assert from 'node:assert/strict';
import type { ExecutionContext } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { lastValueFrom, of, throwError } from 'rxjs';
import { StandardListInterceptor } from './standard-list.interceptor';

const rows = [
  { id: '1', createdAt: '2026-01-01', name: 'alpha' },
  { id: '2', createdAt: '2026-01-02', name: 'beta' },
  { id: '3', createdAt: '2026-01-03', name: 'gamma' },
];

function context(query: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = {
    getHeader: (key: string) => headers[key],
    setHeader: (key: string, value: string) => { headers[key] = value; return res; },
  } as unknown as Response;
  const req = { method: 'GET', query };
  return {
    ctx: {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext,
    headers,
  };
}

async function run() {
  const interceptor = new StandardListInterceptor();

  const plain = context({});
  const plainResult = await lastValueFrom(interceptor.intercept(plain.ctx, { handle: () => of(rows) }));
  assert.equal(plainResult, rows);
  assert.equal(plain.headers['x-total-count'], '3');
  assert.equal(plain.headers['x-has-more'], 'false');

  const sorted = context({ limit: '2', offset: '0', sort: 'name', order: 'desc' });
  const sortedResult = await lastValueFrom(interceptor.intercept(sorted.ctx, { handle: () => of(rows) })) as Array<{ name: string }>;
  assert.deepEqual(sortedResult.map((row) => row.name), ['gamma', 'beta']);
  assert.equal(sorted.headers['x-total-count'], '3');
  assert.equal(sorted.headers['x-has-more'], 'true');
  assert.equal(sorted.headers['x-next-offset'], '2');
  assert.deepEqual(rows.map((row) => row.name), ['alpha', 'beta', 'gamma']);

  const lastPage = context({ limit: '1', offset: '2' });
  const lastResult = await lastValueFrom(interceptor.intercept(lastPage.ctx, { handle: () => of(rows) })) as Array<{ id: string }>;
  assert.deepEqual(lastResult.map((row) => row.id), ['3']);
  assert.equal(lastPage.headers['x-has-more'], 'false');
  assert.equal('x-next-offset' in lastPage.headers, false);

  const existingHeaders = { 'x-total-count': '99', 'x-limit': '10' };
  const skipped = context({ limit: '1' }, existingHeaders);
  const skippedResult = await lastValueFrom(interceptor.intercept(skipped.ctx, { handle: () => of(rows) }));
  assert.equal(skippedResult, rows);
  assert.equal(skipped.headers['x-limit'], '10');

  const dbHeaders = context({ limit: '1' });
  const dbResult = await lastValueFrom(interceptor.intercept(dbHeaders.ctx, {
    handle: () => {
      dbHeaders.headers['x-total-count'] = '3';
      dbHeaders.headers['x-limit'] = '50';
      return of(rows);
    },
  }));
  assert.equal(dbResult, rows);
  assert.equal(dbHeaders.headers['x-limit'], '50');

  const nonArray = context({});
  const nonArrayResult = await lastValueFrom(interceptor.intercept(nonArray.ctx, { handle: () => of({ ok: true }) }));
  assert.deepEqual(nonArrayResult, { ok: true });

  for (const query of [{ limit: '0' }, { limit: '101' }, { offset: '-1' }, { sort: '__proto__' }, { order: 'sideways' }]) {
    let error: unknown;
    try {
      await lastValueFrom(interceptor.intercept(context(query).ctx, { handle: () => of(rows) }));
    } catch (caught) {
      error = caught;
    }
    assert.ok(error instanceof BadRequestException, `expected 400 for ${JSON.stringify(query)}`);
  }

  const errorContext = context({});
  let propagated = false;
  try {
    await lastValueFrom(interceptor.intercept(errorContext.ctx, { handle: () => throwError(() => new Error('boom')) }));
  } catch (error) {
    propagated = (error as Error).message === 'boom';
  }
  assert.equal(propagated, true);

  console.log('standard list interceptor spec: OK');
}

run();
