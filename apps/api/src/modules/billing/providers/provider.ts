import { BadRequestException } from '@nestjs/common';
import type { BillingProviderAdapter, BillingProviderDescriptor } from './types';
import { ManualBillingProvider } from './manual.provider';

const registry = new Map<string, BillingProviderAdapter>([
  ['manual', new ManualBillingProvider()],
]);

export function listBillingProviders(): BillingProviderDescriptor[] {
  return [...registry.values()].map((provider) => ({
    providerKey: provider.providerKey,
    eligible: provider.eligible,
    mode: provider.mode,
  }));
}

export function getBillingProvider(providerKey: string): BillingProviderAdapter {
  const provider = registry.get(providerKey);
  if (!provider || !provider.eligible) throw new BadRequestException(`Billing provider is not eligible: ${providerKey}`);
  return provider;
}

export function registerBillingProvider(provider: BillingProviderAdapter): void {
  registry.set(provider.providerKey, provider);
}
