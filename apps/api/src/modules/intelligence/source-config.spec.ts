import 'reflect-metadata';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { validateSignalSourceConfig } from './source-config';

function expectBadRequest(fn: () => unknown, match?: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof BadRequestException, `expected BadRequestException${match ? ` matching ${match}` : ''}`);
  if (match) assert.match(String(caught.message), match);
}

function run() {
  assert.deepEqual(validateSignalSourceConfig('manual', undefined), {});
  assert.deepEqual(validateSignalSourceConfig('manual', null), {});
  assert.deepEqual(validateSignalSourceConfig('manual', {}), {});
  assert.deepEqual(validateSignalSourceConfig('mock-search', {}), {});
  assert.deepEqual(validateSignalSourceConfig('serpapi-search', {}), {});
  assert.deepEqual(validateSignalSourceConfig('google-trends', {}), {});
  expectBadRequest(() => validateSignalSourceConfig('google-trends', { geo: 'US' }), /unsupported config key/);
  assert.deepEqual(validateSignalSourceConfig('serpapi-search', { engine: 'google' }), { engine: 'google' });
  assert.deepEqual(validateSignalSourceConfig('serpapi-search', { engine: 'google_news' }), { engine: 'google_news' });

  const input = { engine: 'google_news' };
  const cleaned = validateSignalSourceConfig('serpapi-search', input);
  assert.notEqual(cleaned, input);
  assert.deepEqual(cleaned, input);

  expectBadRequest(() => validateSignalSourceConfig('unknown', {}), /unsupported signal source type/);
  expectBadRequest(() => validateSignalSourceConfig('Manual', {}), /unsupported signal source type/);
  expectBadRequest(() => validateSignalSourceConfig('constructor', {}), /unsupported signal source type/);
  expectBadRequest(() => validateSignalSourceConfig('__proto__', {}), /unsupported signal source type/);
  expectBadRequest(() => validateSignalSourceConfig('', {}), /unsupported signal source type/);

  expectBadRequest(() => validateSignalSourceConfig('manual', [] as unknown as Record<string, unknown>), /plain JSON object/);
  expectBadRequest(() => validateSignalSourceConfig('manual', new Date() as unknown as Record<string, unknown>), /plain JSON object/);

  expectBadRequest(() => validateSignalSourceConfig('manual', { engine: 'google' }), /unsupported config key/);
  expectBadRequest(() => validateSignalSourceConfig('mock-search', { query: 'x' }), /unsupported config key/);
  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { num: 10 }), /unsupported config key/);
  assert.deepEqual(validateSignalSourceConfig('newsapi', {}), {});
  assert.deepEqual(validateSignalSourceConfig('newsapi', { category: 'business' }), { category: 'business' });
  expectBadRequest(() => validateSignalSourceConfig('newsapi', { category: 'nope' }), /unsupported newsapi category/);
  expectBadRequest(() => validateSignalSourceConfig('google-trends', { engine: 'google' }), /unsupported config key/);
  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>), /unsupported config key/);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);

  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { engine: 'bing' }), /unsupported serpapi engine/);
  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { engine: 'Google' }), /unsupported serpapi engine/);
  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { engine: 123 }), /unsupported serpapi engine/);
  expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { engine: null }), /unsupported serpapi engine/);

  for (const key of ['apiKey', 'api_key', 'API-KEY', 'secret', 'accessToken', 'password', 'authorization', 'credentials']) {
    expectBadRequest(() => validateSignalSourceConfig('serpapi-search', { [key]: 'value' }), /must not contain credential field/);
  }

  console.log('source-config spec: OK');
}

run();
