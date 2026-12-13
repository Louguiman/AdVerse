export * from './types';
export * from './cost';
export * from './schema';
export * from './registry';
export * from './budget';
export * from './circuit-breaker';
export * from './redact';
export * from './gateway';
export * from './adapters/mock';
export * from './adapters/openrouter';

import { MockAdapter } from './adapters/mock';
import { OpenRouterAdapter } from './adapters/openrouter';
import { DEFAULT_MODEL_CATALOG, ModelRegistry } from './registry';
import type { AIProviderAdapter } from './types';

export const DEFAULT_REGISTRY = new ModelRegistry(DEFAULT_MODEL_CATALOG);

export function createAdaptersFromEnv(env: NodeJS.ProcessEnv = process.env): AIProviderAdapter[] {
  const adapters: AIProviderAdapter[] = [new MockAdapter()];
  if (env.OPENROUTER_API_KEY) {
    adapters.push(
      new OpenRouterAdapter({
        apiKey: env.OPENROUTER_API_KEY,
        referer: env.OPENROUTER_REFERER,
        title: env.OPENROUTER_TITLE,
      }),
    );
  }
  return adapters;
}
