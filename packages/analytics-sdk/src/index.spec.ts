import { createAnalyticsClient } from './index';
import type { AnalyticsFetch, AnalyticsFetchInit } from './types';

function assertEqual(actual: unknown, expected: unknown, message?: string): void {
  if (actual !== expected) {
    throw new Error(message ?? `Expected ${String(expected)} but received ${String(actual)}`);
  }
}

async function assertRejects(run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!pattern.test(message)) throw new Error(`Expected rejection matching ${pattern} but received: ${message}`);
    return;
  }
  throw new Error(`Expected rejection matching ${pattern}`);
}

async function main() {
  const calls: Array<{ url: string; init: AnalyticsFetchInit }> = [];
  const fetcher: AnalyticsFetch = async (url, init) => {
    calls.push({ url, init });
    return { status: 202, text: async () => '' };
  };
  const client = createAnalyticsClient({
    baseUrl: 'http://localhost:3000/',
    workspaceId: 'ws-spec',
    fetch: fetcher,
    getAuthorization: () => 'token-spec',
    consent: { analytics: true, advertising: false },
  });

  assertEqual(client.track({
    eventId: 'evt-1', sourceKey: 'site', streamKey: 'views', schemaVersion: 1,
    payload: { path: '/spec', value: 42, email: 'user@example.com', password: 'secret' },
  }), true);
  assertEqual(client.track({
    eventId: 'evt-2', sourceKey: 'site', streamKey: 'views', schemaVersion: 1,
    consentCategory: 'advertising', payload: { path: '/ads' },
  }), false);
  assertEqual(client.track({
    eventId: 'evt-1', sourceKey: 'site', streamKey: 'views', schemaVersion: 1,
    payload: { path: '/duplicate' },
  }), false);

  const result = await client.flush();
  assertEqual(result.sent, 1);
  assertEqual(client.size(), 0);
  assertEqual(calls.length, 1);
  assertEqual(calls[0].url, 'http://localhost:3000/api/v1/analytics/collector');
  assertEqual(calls[0].init.headers.authorization, 'Bearer token-spec');
  assertEqual(calls[0].init.headers['x-adverse-workspace'], 'ws-spec');
  const body = JSON.parse(calls[0].init.body) as { events: Array<{ eventId: string; payload: Record<string, unknown> }> };
  assertEqual(body.events.length, 1);
  assertEqual(body.events[0].eventId, 'evt-1');
  assertEqual(body.events[0].payload.path, '/spec');
  assertEqual(body.events[0].payload.value, 42);
  assertEqual(body.events[0].payload.email, undefined);
  assertEqual(body.events[0].payload.password, undefined);

  let fail = true;
  const retryFetcher: AnalyticsFetch = async () => fail
    ? { status: 429, text: async () => 'rate limited' }
    : { status: 202, text: async () => '' };
  const retryClient = createAnalyticsClient({
    baseUrl: 'http://localhost:3000', workspaceId: 'ws-spec', fetch: retryFetcher,
    consent: { analytics: true },
  });
  assertEqual(retryClient.track({
    eventId: 'evt-retry', sourceKey: 'site', streamKey: 'views', schemaVersion: 1,
    payload: { path: '/retry' },
  }), true);
  await assertRejects(() => retryClient.flush(), /rate limited/);
  assertEqual(retryClient.size(), 1);
  fail = false;
  assertEqual((await retryClient.flush()).sent, 1);
  assertEqual(retryClient.size(), 0);
  console.log('analytics sdk spec: OK');
}

void main().catch((error) => {
  console.error(error);
  const runtime = globalThis as { process?: { exitCode?: number } };
  if (runtime.process) runtime.process.exitCode = 1;
});
