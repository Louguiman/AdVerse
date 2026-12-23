import 'reflect-metadata';
import { BadRequestException, ConflictException, ExecutionContext } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { lastValueFrom, of, throwError } from 'rxjs';
import type { Request, Response } from 'express';
import { resetApiEnvCacheForTests } from '../../config/env';
import { IdempotencyInterceptor } from './idempotency.interceptor';

interface Row {
  request_hash: string;
  status_code: number;
  response_body: unknown;
  expires_at: Date;
}

interface FakeRequest extends Partial<Request> {
  workspaceId?: string;
  route?: { path?: string | string[] };
}

type QueryRecord = { sql: string; params: unknown[] };

function createHarness(initialRows: Row[] = []) {
  const rows = [...initialRows];
  const queries: QueryRecord[] = [];
  const manager = {
    query: async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      if (sql.startsWith('SELECT request_hash')) return rows;
      return [];
    },
  } as unknown as EntityManager;
  const dataSource = {
    transaction: async (callback: (entityManager: EntityManager) => Promise<unknown>) => callback(manager),
  } as unknown as DataSource;
  const headers: Array<[string, string]> = [];
  const res = {
    statusCode: 201,
    status: (code: number) => {
      res.statusCode = code;
      return res;
    },
    setHeader: (key: string, value: string) => {
      headers.push([key, value]);
      return res;
    },
  } as unknown as Response;
  return { rows, queries, dataSource, res, headers };
}

function createContext(req: FakeRequest, res: Response): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;
}

function postRequest(key?: string, body: unknown = { name: 'first' }): FakeRequest {
  return {
    method: 'POST',
    baseUrl: '',
    path: '/api/v1/portfolios',
    originalUrl: '/api/v1/portfolios',
    route: { path: '/api/v1/portfolios' },
    workspaceId: '11111111-1111-4111-8111-111111111111',
    body,
    headers: key ? { 'idempotency-key': key } : {},
  };
}

async function run() {
  process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'postgresql://adverse:change-me@127.0.0.1:5432/adverse';
  resetApiEnvCacheForTests();

  const first = createHarness();
  const interceptor = new IdempotencyInterceptor(first.dataSource);
  const firstResult = await lastValueFrom(
    await interceptor.intercept(createContext(postRequest('key-1'), first.res), { handle: () => of({ id: 'portfolio-1' }) }),
  );
  if (JSON.stringify(firstResult) !== JSON.stringify({ id: 'portfolio-1' })) throw new Error('first response mismatch');
  if (first.res.statusCode !== 201) throw new Error(`expected 201, got ${first.res.statusCode}`);
  const insert = first.queries.find((entry) => entry.sql.startsWith('INSERT INTO idempotency_records'));
  if (!insert) throw new Error('missing idempotency insert');
  const requestHash = insert.params[4] as string;

  const replay = createHarness([{ request_hash: requestHash, status_code: 201, response_body: { id: 'portfolio-1' }, expires_at: new Date(Date.now() + 60_000) }]);
  const replayInterceptor = new IdempotencyInterceptor(replay.dataSource);
  const replayResult = await lastValueFrom(
    await replayInterceptor.intercept(createContext(postRequest('key-1'), replay.res), {
      handle: () => {
        throw new Error('handler should not run on replay');
      },
    }),
  );
  if (JSON.stringify(replayResult) !== JSON.stringify({ id: 'portfolio-1' })) throw new Error('replay response mismatch');
  if (replay.res.statusCode !== 201) throw new Error(`replay status mismatch: ${replay.res.statusCode}`);
  if (!replay.headers.some(([name, value]) => name === 'x-idempotent-replay' && value === 'true')) {
    throw new Error('missing replay header');
  }

  const conflict = createHarness([{ request_hash: 'different', status_code: 201, response_body: null, expires_at: new Date(Date.now() + 60_000) }]);
  let conflictError: unknown;
  try {
    await new IdempotencyInterceptor(conflict.dataSource).intercept(
      createContext(postRequest('key-1'), conflict.res),
      { handle: () => of({}) },
    );
  } catch (error) {
    conflictError = error;
  }
  if (!(conflictError instanceof ConflictException)) throw new Error('expected ConflictException on payload mismatch');

  const invalid = createHarness();
  let invalidError: unknown;
  try {
    await new IdempotencyInterceptor(invalid.dataSource).intercept(
      createContext(postRequest('bad key!'), invalid.res),
      { handle: () => of({}) },
    );
  } catch (error) {
    invalidError = error;
  }
  if (!(invalidError instanceof BadRequestException)) throw new Error('expected BadRequestException on invalid key');

  const noWorkspace = createHarness();
  const noWorkspaceResult = await lastValueFrom(
    await new IdempotencyInterceptor(noWorkspace.dataSource).intercept(
      createContext({ ...postRequest('key-1'), workspaceId: undefined }, noWorkspace.res),
      { handle: () => of({ ok: true }) },
    ),
  );
  if (JSON.stringify(noWorkspaceResult) !== JSON.stringify({ ok: true })) throw new Error('unauthenticated bypass failed');
  if (noWorkspace.queries.length !== 0) throw new Error('unexpected DB access without workspace');

  const errorCase = createHarness();
  let handlerError: unknown;
  try {
    await lastValueFrom(
      await new IdempotencyInterceptor(errorCase.dataSource).intercept(
        createContext(postRequest('key-error'), errorCase.res),
        { handle: () => throwError(() => new BadRequestException('invalid')) },
      ),
    );
  } catch (error) {
    handlerError = error;
  }
  if (!(handlerError instanceof BadRequestException)) throw new Error('handler error not propagated');
  if (errorCase.queries.some((entry) => entry.sql.startsWith('INSERT INTO idempotency_records'))) {
    throw new Error('failed handler response was cached');
  }

  console.log('idempotency interceptor spec: OK');
}

void run();
