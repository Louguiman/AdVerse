import type { CollectedSignal, IntelligenceProvider, ProviderCollectInput, SignalCollectionResult, SignalType } from './types';
import { assertProviderCircuit, assertProviderQuota, getProviderQuotaEnforcer, recordProviderFailure, recordProviderSuccess } from './provider-guards';

type FetchLike = typeof fetch;

export class GoogleTrendsProvider implements IntelligenceProvider {
  readonly providerId = 'google-trends';
  readonly capabilities = ['collectSignals'] as const;
  private readonly fetchFn: FetchLike;

  constructor(fetchFn: FetchLike = fetch) {
    this.fetchFn = fetchFn;
  }

  async collectSignals(input: ProviderCollectInput): Promise<SignalCollectionResult> {
    const query = (input.query ?? '').trim();
    if (!query) throw new Error('query is required for google-trends');
    const keywords = query.split(',').map((k) => k.trim()).filter(Boolean);
    if (keywords.length === 0) throw new Error('query is required for google-trends');
    const limit = Math.min(Math.max(input.limit ?? 5, 1), 25);
    assertProviderCircuit(this.providerId);
    assertProviderQuota(this.providerId);
    const quotaEnforcer = input.quota ? getProviderQuotaEnforcer(input.quota) : null;
    if (quotaEnforcer) quotaEnforcer.check();
    const req = {
      comparisonItem: keywords.map((k) => ({ keyword: k, geo: input.marketCode ?? 'US', time: 'today 12-m' })),
      category: 0,
      property: '',
    };
    const url = new URL('https://trends.google.com/trends/api/explore');
    url.searchParams.set('hl', 'en-US');
    url.searchParams.set('tz', '0');
    url.searchParams.set('req', JSON.stringify(req));
    try {
      const res = await this.fetchFn(url.toString(), { method: 'GET', headers: { accept: 'application/json', 'user-agent': 'adverse/1.0' } });
      if (!res.ok) {
        recordProviderFailure(this.providerId);
        throw new Error(`google-trends request failed: ${res.status}`);
      }
      const body = await res.json() as Record<string, unknown>;
      if (!body || typeof body !== 'object') {
        recordProviderFailure(this.providerId);
        throw new Error('google-trends invalid response');
      }
      const now = new Date().toISOString();
      const signals: CollectedSignal[] = keywords.slice(0, limit).map((k) => ({
        title: k,
        signalType: 'search_trend' as SignalType,
        observedAt: now,
        marketCode: input.marketCode,
        locale: input.locale,
        rawData: { source: 'google-trends', keywords },
      }));
      recordProviderSuccess(this.providerId);
      return { providerId: this.providerId, signals };
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('google-trends request failed:'))) recordProviderFailure(this.providerId);
      throw err;
    }
  }
}
