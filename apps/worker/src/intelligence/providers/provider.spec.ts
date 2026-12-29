import assert from 'node:assert/strict';
import { getProvider, listProviders, registerProvider, validateSignalCollection } from './provider';
import { GoogleTrendsProvider } from './google-trends.provider';
import { NewsApiProvider } from './newsapi.provider';
import { resetProviderGuardsForTests, resetProviderQuotaEnforcersForTests } from './provider-guards';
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
  // google-trends provider
  assert.ok(listProviders().includes('google-trends'));
  assert.ok(listProviders().includes('newsapi'));
  const gtMissing = getProvider('google-trends');
  await assert.rejects(() => gtMissing.collectSignals({ workspaceId: 'ws-test', limit: 1 }), /query is required for google-trends/);
  const gtFetch = async () => ({ ok: true, json: async () => ({}) }) as unknown as Response;
  const gtProviderMock = new GoogleTrendsProvider(gtFetch);
  const gtResult = validateSignalCollection(await gtProviderMock.collectSignals({ workspaceId: 'ws-test', query: 'ai, cloud', limit: 5 }));
  assert.equal(gtResult.signals.length, 2);
  assert.ok(gtResult.signals.every((s) => s.signalType === 'search_trend'));
  const newsNoKey = getProvider('newsapi');
  await assert.rejects(() => newsNoKey.collectSignals({ workspaceId: 'ws-test' }), /NEWSAPI_API_KEY is required/);
  const prevNewsKey = process.env.NEWSDUMMY_NEWSAPI_KEY;
  process.env.NEWSDUMMY_NEWSAPI_KEY = 'news-key';
  const newsFetch = async () => ({ ok: true, json: async () => ({ status: 'ok', articles: [{ title: 'Headline', url: 'https://example.com/h', description: 'desc', publishedAt: '2026-01-01T00:00:00Z', source: { name: 'Example' } }] }) }) as unknown as Response;
  const newsProvider = new NewsApiProvider(newsFetch, 'env:NEWSDUMMY_NEWSAPI_KEY');
  const newsResult = validateSignalCollection(await newsProvider.collectSignals({ workspaceId: 'ws-test', limit: 5 }));
  assert.equal(newsResult.signals.length, 1);
  assert.equal(newsResult.signals[0].signalType, 'news');
  assert.equal(newsResult.signals[0].sourceUrl, 'https://example.com/h');
  if (prevNewsKey === undefined) delete process.env.NEWSDUMMY_NEWSAPI_KEY; else process.env.NEWSDUMMY_NEWSAPI_KEY = prevNewsKey;

  resetProviderGuardsForTests();
  process.env.GOOGLE_TRENDS_MAX_REQUESTS_PER_MINUTE = '1';
  const quotaGt = new GoogleTrendsProvider(async () => ({ ok: true, json: async () => ({}) }) as unknown as Response);
  await quotaGt.collectSignals({ workspaceId: 'ws-test', query: 'one' });
  await assert.rejects(() => quotaGt.collectSignals({ workspaceId: 'ws-test', query: 'two' }), /google-trends quota exceeded/);
  process.env.GOOGLE_TRENDS_MAX_REQUESTS_PER_MINUTE = '30';

  resetProviderQuotaEnforcersForTests();
  const quotaGt1 = new GoogleTrendsProvider(async () => ({ ok: true, json: async () => ({}) }) as unknown as Response);
  await quotaGt1.collectSignals({ workspaceId: 'ws-test', query: 'one', quota: { providerId: 'google-trends', maxRequests: 1, maxCost: 1 } });
  await assert.rejects(() => quotaGt1.collectSignals({ workspaceId: 'ws-test', query: 'two', quota: { providerId: 'google-trends', maxRequests: 1, maxCost: 1 } }), /google-trends quota exceeded/);
  resetProviderQuotaEnforcersForTests();
  const quotaGt2 = new GoogleTrendsProvider(async () => ({ ok: true, json: async () => ({}) }) as unknown as Response);
  await quotaGt2.collectSignals({ workspaceId: 'ws-test', query: 'one', quota: { providerId: 'google-trends', maxRequests: 5, maxCost: 1 } });
  await assert.rejects(() => quotaGt2.collectSignals({ workspaceId: 'ws-test', query: 'two', quota: { providerId: 'google-trends', maxRequests: 5, maxCost: 1 } }), /google-trends cost cap exceeded/);

  const prevNewsKey2 = process.env.NEWSDUMMY_NEWSAPI_KEY;
  process.env.NEWSDUMMY_NEWSAPI_KEY = 'news-key';
  const newsQuotaFetch = async () => ({ ok: true, json: async () => ({ status: 'ok', articles: [] }) }) as unknown as Response;
  resetProviderQuotaEnforcersForTests();
  const newsQuotaProvider = new NewsApiProvider(newsQuotaFetch, 'env:NEWSDUMMY_NEWSAPI_KEY');
  await newsQuotaProvider.collectSignals({ workspaceId: 'ws-test', quota: { providerId: 'newsapi', maxRequests: 1, maxCost: 1 } });
  await assert.rejects(() => newsQuotaProvider.collectSignals({ workspaceId: 'ws-test', quota: { providerId: 'newsapi', maxRequests: 1, maxCost: 1 } }), /newsapi quota exceeded/);
  if (prevNewsKey2 === undefined) delete process.env.NEWSDUMMY_NEWSAPI_KEY; else process.env.NEWSDUMMY_NEWSAPI_KEY = prevNewsKey2;

  console.log('provider spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
