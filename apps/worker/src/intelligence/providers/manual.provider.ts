import type { IntelligenceProvider, ProviderCollectInput, SignalCollectionResult } from './types';

export class ManualProvider implements IntelligenceProvider {
  readonly providerId = 'manual';
  readonly capabilities = ['collectSignals'] as const;

  async collectSignals(_input: ProviderCollectInput): Promise<SignalCollectionResult> {
    return { providerId: this.providerId, signals: [] };
  }
}
