import { GenericHmacMonetizationProvider } from './generic-hmac.provider';
import type { MonetizationProviderAdapter } from './types';

const generic = new GenericHmacMonetizationProvider();
const registry = new Map<string, MonetizationProviderAdapter>([
  ['adsense', new GenericHmacMonetizationProvider('adsense')],
  ['partner-webhook', new GenericHmacMonetizationProvider('partner-webhook')],
  ['generic-hmac', generic],
]);

export function getMonetizationProvider(providerKey: string): MonetizationProviderAdapter {
  return registry.get(providerKey) ?? generic;
}

export function registerMonetizationProvider(adapter: MonetizationProviderAdapter): void {
  registry.set(adapter.providerKey, adapter);
}

export function listMonetizationProviders(): string[] {
  return [...registry.keys()].sort();
}
