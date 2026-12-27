import type { CollectedSignal, IntelligenceProvider, ProviderCollectInput, SignalCollectionResult, SignalType } from './types';
import { resolveSecretRef } from '@adverse/secrets';

type FetchLike = typeof fetch;

type CircuitState = { failures: number; openedUntil: number };

const circuit: CircuitState = { failures: 0, openedUntil: 0 };
const requestTimestamps: number[] = [];

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function resetRateWindow(now: number, windowMs: number): void {
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > windowMs) requestTimestamps.shift();
}

function assertQuota(now = Date.now()): void {
  const maxPerMinute = envInt('SERPAPI_MAX_REQUESTS_PER_MINUTE', 30);
  if (maxPerMinute <= 0) return;
  resetRateWindow(now, 60_000);
  if (requestTimestamps.length >= maxPerMinute) throw new Error('serpapi quota exceeded');
  requestTimestamps.push(now);
}

function assertCircuit(now = Date.now()): void {
  if (circuit.openedUntil > now) throw new Error('serpapi circuit open');
}

function recordSuccess(): void {
  circuit.failures = 0;
  circuit.openedUntil = 0;
}

function recordFailure(now = Date.now()): void {
  const threshold = envInt('SERPAPI_CIRCUIT_FAILURES', 5);
  const cooldownMs = envInt('SERPAPI_CIRCUIT_COOLDOWN_MS', 60_000);
  circuit.failures += 1;
  if (threshold > 0 && circuit.failures >= threshold) {
    circuit.openedUntil = now + cooldownMs;
  }
}

function normalizeText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : undefined;
}

function normalizeDate(value: unknown): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

function mapOrganic(item: Record<string, unknown>, input: ProviderCollectInput): CollectedSignal | null {
  const title = normalizeText(item.title, 240);
  if (!title) return null;
  const link = normalizeText(item.link, 2000);
  return {
    externalId: normalizeText(item.position != null ? `serp:organic:${String(item.position)}:${link ?? title}` : undefined, 255) ?? `serp:organic:${title}`,
    title,
    description: normalizeText(item.snippet, 1000),
    signalType: 'keyword' as SignalType,
    sourceUrl: link,
    observedAt: normalizeDate(item.date),
    locale: input.locale,
    marketCode: input.marketCode,
    rawData: { source: 'serpapi', engine: 'google', position: item.position ?? null },
  };
}

function mapNews(item: Record<string, unknown>, input: ProviderCollectInput): CollectedSignal | null {
  const title = normalizeText(item.title, 240);
  if (!title) return null;
  const link = normalizeText(item.link, 2000);
  return {
    externalId: normalizeText(item.link ? `serp:news:${link}` : undefined, 255) ?? `serp:news:${title}`,
    title,
    description: normalizeText(item.snippet ?? item.source, 1000),
    signalType: 'news' as SignalType,
    sourceUrl: link,
    observedAt: normalizeDate(item.date),
    locale: input.locale,
    marketCode: input.marketCode,
    rawData: { source: 'serpapi', engine: 'google_news', publisher: item.source ?? null },
  };
}

export class SerpApiSearchProvider implements IntelligenceProvider {
  readonly providerId = 'serpapi-search';
  readonly capabilities = ['collectSignals'] as const;
  private readonly fetchFn: FetchLike;
  private readonly apiKeyRef?: string;

  constructor(fetchFn: FetchLike = fetch, apiKeyRef?: string) {
    this.fetchFn = fetchFn;
    this.apiKeyRef = apiKeyRef;
  }

  static resetStateForTests(): void {
    circuit.failures = 0;
    circuit.openedUntil = 0;
    requestTimestamps.length = 0;
  }

  async collectSignals(input: ProviderCollectInput): Promise<SignalCollectionResult> {
    let apiKey: string | undefined;
    if (this.apiKeyRef) {
      apiKey = resolveSecretRef(this.apiKeyRef) ?? undefined;
    } else {
      apiKey = process.env.SERPAPI_API_KEY?.trim();
    }
    if (!apiKey) throw new Error(this.apiKeyRef ? 'SERPAPI_API_KEY_REF is required' : 'SERPAPI_API_KEY is required');

    assertCircuit();
    assertQuota();

    const query = (input.query ?? '').trim();
    if (!query) throw new Error('query is required for serpapi-search');
    const limit = Math.min(Math.max(input.limit ?? 5, 1), 25);
    const engine = normalizeText(input.sourceConfig?.engine, 40) ?? 'google';
    if (!['google', 'google_news'].includes(engine)) throw new Error(`unsupported serpapi engine: ${engine}`);

    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', engine);
    url.searchParams.set('q', query);
    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('num', String(limit));
    if (input.locale) url.searchParams.set('hl', input.locale.slice(0, 10));
    if (input.marketCode) url.searchParams.set('gl', input.marketCode.slice(0, 10).toLowerCase());

    const timeoutMs = envInt('SERPAPI_TIMEOUT_MS', 10_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await this.fetchFn(url.toString(), { method: 'GET', signal: controller.signal, headers: { accept: 'application/json' } });
      if (!res.ok) {
        recordFailure();
        throw new Error(`serpapi request failed: ${res.status}`);
      }
      const body = await res.json() as Record<string, unknown>;
      const signals: CollectedSignal[] = [];
      const organic = Array.isArray(body.organic_results) ? body.organic_results as Array<Record<string, unknown>> : [];
      const news = Array.isArray(body.news_results) ? body.news_results as Array<Record<string, unknown>> : [];
      for (const item of organic) {
        const mapped = mapOrganic(item, input);
        if (mapped) signals.push(mapped);
        if (signals.length >= limit) break;
      }
      for (const item of news) {
        if (signals.length >= limit) break;
        const mapped = mapNews(item, input);
        if (mapped) signals.push(mapped);
      }
      recordSuccess();
      return { providerId: this.providerId, signals: signals.slice(0, limit) };
    } catch (err) {
      if (!(err instanceof Error && err.message.startsWith('serpapi request failed:'))) recordFailure();
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
