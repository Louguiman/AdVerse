import { ManualProvider } from './manual.provider';
import { MockSearchProvider } from './mock-search.provider';
import { SerpApiSearchProvider } from './serpapi-search.provider';
import { GoogleTrendsProvider } from './google-trends.provider';
import { NewsApiProvider } from './newsapi.provider';
import type { CollectedSignal, IntelligenceProvider, ProviderCollectInput, SignalCollectionResult, SignalType } from './types';

export type { CollectedSignal, IntelligenceProvider, ProviderCollectInput, SignalCollectionResult, SignalType };

const registry = new Map<string, () => IntelligenceProvider>([
  ['manual', () => new ManualProvider()],
  ['mock-search', () => new MockSearchProvider()],
  ['serpapi-search', () => new SerpApiSearchProvider(undefined, process.env.SERPAPI_API_KEY_REF)],
  ['google-trends', () => new GoogleTrendsProvider()],
  ['newsapi', () => new NewsApiProvider(undefined, process.env.NEWSAPI_API_KEY_REF)],
]);

export function registerProvider(providerId: string, factory: () => IntelligenceProvider): void {
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(providerId)) throw new Error(`invalid provider id: ${providerId}`);
  registry.set(providerId, factory);
}

export function listProviders(): string[] {
  return [...registry.keys()].sort();
}

export function getProvider(providerId: string): IntelligenceProvider {
  const key = providerId.trim().toLowerCase();
  const factory = registry.get(key);
  if (!factory) throw new Error(`unknown intelligence provider: ${providerId}`);
  return factory();
}

const SIGNAL_TYPES = new Set<SignalType>(['search_trend', 'keyword', 'news', 'competitor', 'social', 'forum', 'product_launch', 'dataset']);

export function validateSignalCollection(result: SignalCollectionResult): SignalCollectionResult {
  if (!result || typeof result.providerId !== 'string' || !Array.isArray(result.signals)) throw new Error('invalid provider result');
  for (const s of result.signals) {
    if (!s.title || typeof s.title !== 'string') throw new Error('signal.title required');
    if (!SIGNAL_TYPES.has(s.signalType)) throw new Error(`invalid signalType: ${String(s.signalType)}`);
    if (!s.observedAt || Number.isNaN(Date.parse(s.observedAt))) throw new Error('signal.observedAt must be ISO timestamp');
  }
  return result;
}
