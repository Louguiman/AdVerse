import type { CollectedSignal, IntelligenceProvider, ProviderCollectInput, SignalCollectionResult, SignalType } from './types';
import { resolveSecretRef } from '@adverse/secrets';
import { assertProviderCircuit, assertProviderQuota, getProviderQuotaEnforcer, recordProviderFailure, recordProviderSuccess } from './provider-guards';

type FetchLike = typeof fetch;

function normalizeText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

export class NewsApiProvider implements IntelligenceProvider {
  readonly providerId = 'newsapi';
  readonly capabilities = ['collectSignals'] as const;
  private readonly fetchFn: FetchLike;
  private readonly apiKeyRef?: string;

  constructor(fetchFn: FetchLike = fetch, apiKeyRef?: string) {
    this.fetchFn = fetchFn;
    this.apiKeyRef = apiKeyRef;
  }

  async collectSignals(input: ProviderCollectInput): Promise<SignalCollectionResult> {
    let apiKey: string | undefined;
    if (this.apiKeyRef) {
      apiKey = resolveSecretRef(this.apiKeyRef) ?? undefined;
    } else {
      apiKey = process.env.NEWSAPI_API_KEY?.trim() || undefined;
    }
    if (!apiKey) throw new Error(this.apiKeyRef ? 'NEWSAPI_API_KEY_REF is required' : 'NEWSAPI_API_KEY is required');
    const limit = Math.min(Math.max(input.limit ?? 5, 1), 25);
    assertProviderCircuit(this.providerId);
    assertProviderQuota(this.providerId);
    const quotaEnforcer = input.quota ? getProviderQuotaEnforcer(input.quota) : null;
    if (quotaEnforcer) quotaEnforcer.check();
    const category = normalizeText(input.sourceConfig?.category, 32) ?? 'business';
    const country = normalizeText(input.marketCode, 8) ?? 'us';
    const url = new URL('https://newsapi.org/v2/top-headlines');
    url.searchParams.set('category', category);
    url.searchParams.set('country', country);
    url.searchParams.set('apiKey', apiKey);
    try {
      const res = await this.fetchFn(url.toString(), { method: 'GET', headers: { accept: 'application/json' } });
      if (!res.ok) {
        recordProviderFailure(this.providerId);
        throw new Error(`newsapi request failed: ${res.status}`);
      }
      const body = await res.json() as Record<string, unknown>;
      if (!body || body.status !== 'ok' || !Array.isArray(body.articles)) {
        recordProviderFailure(this.providerId);
        throw new Error('newsapi invalid response');
      }
      const now = new Date().toISOString();
      const signals: CollectedSignal[] = (body.articles as Array<Record<string, unknown>>).slice(0, limit).map((item) => {
        const source = item.source as Record<string, unknown> | undefined;
        const sourceName = source && typeof source.name === 'string' ? source.name : undefined;
        const publishedAt = typeof item.publishedAt === 'string' && item.publishedAt ? item.publishedAt : now;
        return {
          title: normalizeText(item.title, 240) ?? 'untitled',
          description: normalizeText(item.description, 1000),
          sourceUrl: normalizeText(item.url, 2000),
          observedAt: publishedAt,
          signalType: 'news' as SignalType,
          marketCode: input.marketCode,
          locale: input.locale,
          rawData: { source: 'newsapi', category, country, provider: sourceName },
        };
      });
      recordProviderSuccess(this.providerId);
      return { providerId: this.providerId, signals };
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('newsapi request failed:'))) recordProviderFailure(this.providerId);
      throw err;
    }
  }
}
