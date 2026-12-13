import type { IntelligenceProvider, ProviderCollectInput, SignalCollectionResult } from './types';

export class MockSearchProvider implements IntelligenceProvider {
  readonly providerId = 'mock-search';
  readonly capabilities = ['collectSignals'] as const;

  async collectSignals(input: ProviderCollectInput): Promise<SignalCollectionResult> {
    const q = (input.query ?? 'digital opportunity').trim();
    const now = new Date().toISOString();
    const items = [
      { title: `${q} demand rising`, signalType: 'search_trend' as const },
      { title: `${q} comparison intent`, signalType: 'keyword' as const },
      { title: `${q} market gap`, signalType: 'news' as const },
    ].slice(0, input.limit ?? 3).map((s, i) => ({
      externalId: `mock:${q}:${i}`,
      title: s.title,
      signalType: s.signalType,
      observedAt: now,
      marketCode: input.marketCode,
      locale: input.locale,
      rawData: { query: q, provider: this.providerId, rank: i + 1 },
    }));
    return { providerId: this.providerId, signals: items };
  }
}
