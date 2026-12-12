export interface CollectedSignal {
  externalId?: string;
  title: string;
  description?: string;
  signalType: 'search_trend' | 'keyword' | 'news' | 'competitor' | 'social' | 'forum' | 'product_launch' | 'dataset';
  sourceUrl?: string;
  observedAt: string;
  locale?: string;
  marketCode?: string;
  rawData?: Record<string, unknown>;
}

export interface SignalCollectionResult {
  providerId: string;
  signals: CollectedSignal[];
}

export interface IntelligenceProvider {
  readonly providerId: string;
  readonly capabilities: string[];
  collectSignals(input: { workspaceId: string; marketCode?: string; locale?: string; query?: string; limit?: number }): Promise<SignalCollectionResult>;
}

export class ManualProvider implements IntelligenceProvider {
  readonly providerId = 'manual';
  readonly capabilities = ['collectSignals'];
  async collectSignals(): Promise<SignalCollectionResult> {
    return { providerId: this.providerId, signals: [] };
  }
}

export class MockSearchProvider implements IntelligenceProvider {
  readonly providerId = 'mock-search';
  readonly capabilities = ['collectSignals'];
  async collectSignals(input: { query?: string; marketCode?: string; locale?: string; limit?: number }): Promise<SignalCollectionResult> {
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
      rawData: { query: q, provider: 'mock-search', rank: i + 1 },
    }));
    return { providerId: this.providerId, signals: items };
  }
}

export function getProvider(providerId: string): IntelligenceProvider {
  if (providerId === 'mock-search') return new MockSearchProvider();
  return new ManualProvider();
}
