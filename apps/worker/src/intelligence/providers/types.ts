export type SignalType = 'search_trend' | 'keyword' | 'news' | 'competitor' | 'social' | 'forum' | 'product_launch' | 'dataset';

export interface CollectedSignal {
  externalId?: string;
  title: string;
  description?: string;
  signalType: SignalType;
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

export interface ProviderQuotaInput {
  providerId: string;
  maxRequests: number;
  maxCost: number;
}

export interface ProviderCollectInput {
  workspaceId: string;
  marketCode?: string;
  locale?: string;
  query?: string;
  limit?: number;
  sourceConfig?: Record<string, unknown>;
  quota?: ProviderQuotaInput;
}

export interface IntelligenceProvider {
  readonly providerId: string;
  readonly capabilities: readonly ('collectSignals' | 'enrichKeyword' | 'analyzeCompetitors' | 'estimateMarket')[];
  collectSignals(input: ProviderCollectInput): Promise<SignalCollectionResult>;
}
