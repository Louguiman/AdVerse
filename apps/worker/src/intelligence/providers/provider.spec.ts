import assert from 'node:assert/strict';
import { getProvider, listProviders, registerProvider, validateSignalCollection } from './provider';
import { SerpApiSearchProvider } from './serpapi-search.provider';
import type { IntelligenceProvider } from './provider';

async function main() {
  SerpApiSearchProvider.resetStateForTests();
  const mock = getProvider('mock-search');
  assert.equal(mock.providerId, 'mock-search');
  const result = await mock.collectSignals({ workspaceId: 'ws-test', limit: 2, query: 'ai tools' });
  const valid = validateSignalCollection(result);
  assert.equal(valid.signals.length, 2);
  assert.ok(valid.signals.every((s) => s.signalType && s.observedAt));

  assert.ok(listProviders().includes('manual'));
  assert.throws(() => getProvider('does-not-exist'), /unknown intelligence provider/);
  assert.throws(() => validateSignalCollection({ providerId: 'x', signals: [{ title: 'x', signalType: 'bogus' as never, observedAt: 'nope' }] }), /invalid signalType/);

  // registration contract
  assert.throws(() => registerProvider('Bad Id!', () => mock), /invalid provider id/);
  const custom: IntelligenceProvider = {
    providerId: 'custom-test',
    capabilities: ['collectSignals'],
    async collectSignals(input) {
      return {
        providerId: 'custom-test',
        signals: [{ title: `q:${input.query ?? ''}`, signalType: 'keyword', observedAt: new Date().toISOString() }],
      };
    },
  };
  registerProvider('custom-test', () => custom);
  assert.ok(listProviders().includes('custom-test'));
  const selected = getProvider('CUSTOM-TEST');
  assert.equal(selected.providerId, 'custom-test');
  const customResult = validateSignalCollection(await selected.collectSignals({ workspaceId: 'ws-test', query: 'x' }));
  assert.equal(customResult.signals[0].title, 'q:x');

  // result validation
  assert.throws(() => validateSignalCollection({ providerId: 'x' } as never), /invalid provider result/);
  assert.throws(
    () => validateSignalCollection({ providerId: 'x', signals: [{ title: '', signalType: 'keyword', observedAt: new Date().toISOString() }] } as never),
    /title required/,
  );
  assert.throws(
    () => validateSignalCollection({ providerId: 'x', signals: [{ title: 't', signalType: 'keyword', observedAt: 'not-a-date' }] } as never),
    /observedAt must be ISO timestamp/,
  );

  const prevKey = process.env.SERPAPI_API_KEY;
  const prevQuota = process.env.SERPAPI_MAX_REQUESTS_PER_MINUTE;
  const prevFailures = process.env.SERPAPI_CIRCUIT_FAILURES;
  const prevCooldown = process.env.SERPAPI_CIRCUIT_COOLDOWN_MS;
  const prevTimeout = process.env.SERPAPI_TIMEOUT_MS;
  process.env.SERPAPI_API_KEY = 'test-serp-key';
  process.env.SERPAPI_TIMEOUT_MS = '50';
  SerpApiSearchProvider.resetStateForTests();
  const serp = getProvider('serpapi-search');
  assert.equal(serp.providerId, 'serpapi-search');

  let fetchCalls = 0;
  const serpProvider = new SerpApiSearchProvider(async (url) => {
    fetchCalls += 1;
    assert.match(String(url), /https:\/\/serpapi\.com\/search\.json\?/);
    assert.match(String(url), /q=ai\+tools/);
    assert.match(String(url), /api_key=test-serp-key/);
    return {
      ok: true,
      json: async () => ({
        organic_results: [
          { position: 1, title: 'AI Tools', link: 'https://example.com/ai-tools', snippet: 'Best AI tools', date: '2026-04-20' },
        ],
        news_results: [
          { title: 'AI tools launch', link: 'https://news.example.com/ai', snippet: 'Launch', date: '2026-04-21' },
        ],
      }),
    } as unknown as Response;
  });
  const serpResult = validateSignalCollection(await serpProvider.collectSignals({ workspaceId: 'ws-test', query: 'ai tools', limit: 2, marketCode: 'US', locale: 'en' }));
  assert.equal(fetchCalls, 1);
  assert.equal(serpResult.signals.length, 2);
  assert.equal(serpResult.signals[0].signalType, 'keyword');
  assert.equal(serpResult.signals[1].signalType, 'news');

  const prevRefEnv = process.env.SERPAPI_API_KEY_REF;
  const prevSecretEnv = process.env.SERPAPI_SECRET_REF_KEY;
  process.env.SERPAPI_SECRET_REF_KEY = 'secret-ref-key';
  process.env.SERPAPI_API_KEY_REF = 'env:SERPAPI_SECRET_REF_KEY';
  const refProvider = new SerpApiSearchProvider(async (url) => {
    assert.match(String(url), /api_key=secret-ref-key/);
    return { ok: true, json: async () => ({ organic_results: [], news_results: [] }) } as unknown as Response;
  }, 'env:SERPAPI_SECRET_REF_KEY');
  const refResult = validateSignalCollection(await refProvider.collectSignals({ workspaceId: 'ws-test', query: 'secret ref' }));
  assert.equal(refResult.signals.length, 0);
  if (prevRefEnv === undefined) delete process.env.SERPAPI_API_KEY_REF; else process.env.SERPAPI_API_KEY_REF = prevRefEnv;
  if (prevSecretEnv === undefined) delete process.env.SERPAPI_SECRET_REF_KEY; else process.env.SERPAPI_SECRET_REF_KEY = prevSecretEnv;

  process.env.SERPAPI_MAX_REQUESTS_PER_MINUTE = '1';
  SerpApiSearchProvider.resetStateForTests();
  const quotaProvider = new SerpApiSearchProvider(async () => ({ ok: true, json: async () => ({ organic_results: [] }) } as unknown as Response));
  await quotaProvider.collectSignals({ workspaceId: 'ws-test', query: 'quota' });
  await assert.rejects(() => quotaProvider.collectSignals({ workspaceId: 'ws-test', query: 'quota2' }), /quota exceeded/);

  process.env.SERPAPI_MAX_REQUESTS_PER_MINUTE = '30';
  process.env.SERPAPI_CIRCUIT_FAILURES = '1';
  process.env.SERPAPI_CIRCUIT_COOLDOWN_MS = '60000';
  SerpApiSearchProvider.resetStateForTests();
  const failingProvider = new SerpApiSearchProvider(async () => ({ ok: false, status: 429, json: async () => ({}) } as unknown as Response));
  await assert.rejects(() => failingProvider.collectSignals({ workspaceId: 'ws-test', query: 'fail' }), /request failed: 429/);
  await assert.rejects(() => failingProvider.collectSignals({ workspaceId: 'ws-test', query: 'fail2' }), /circuit open/);

  process.env.SERPAPI_CIRCUIT_FAILURES = prevFailures;
  process.env.SERPAPI_CIRCUIT_COOLDOWN_MS = prevCooldown;
  process.env.SERPAPI_MAX_REQUESTS_PER_MINUTE = prevQuota;
  process.env.SERPAPI_TIMEOUT_MS = prevTimeout;
  process.env.SERPAPI_API_KEY = '';
  SerpApiSearchProvider.resetStateForTests();
  await assert.rejects(() => serpProvider.collectSignals({ workspaceId: 'ws-test', query: 'x' }), /SERPAPI_API_KEY is required/);
  if (prevKey === undefined) delete process.env.SERPAPI_API_KEY; else process.env.SERPAPI_API_KEY = prevKey;
  console.log('provider spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
