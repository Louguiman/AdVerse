import type { ModelCapabilities } from './types';
import { modelKey } from './types';

export interface ModelRequirements {
  requireJson?: boolean;
  requireTools?: boolean;
  minContextTokens?: number;
  minOutputTokens?: number;
  preferredModels?: string[];
  excludeProviders?: string[];
}

export class NoCapableModelError extends Error {
  constructor(public readonly requirements: ModelRequirements) {
    super('no model satisfies the routing requirements');
    this.name = 'NoCapableModelError';
  }
}

function satisfies(capabilities: ModelCapabilities, requirements: ModelRequirements): boolean {
  if (requirements.requireJson && !capabilities.supportsJson) return false;
  if (requirements.requireTools && !capabilities.supportsTools) return false;
  if (requirements.minContextTokens !== undefined && capabilities.contextWindow < requirements.minContextTokens) return false;
  if (requirements.minOutputTokens !== undefined && capabilities.maxOutputTokens < requirements.minOutputTokens) return false;
  if (requirements.excludeProviders?.includes(capabilities.provider)) return false;
  return true;
}

export class ModelRegistry {
  private readonly models = new Map<string, ModelCapabilities>();

  constructor(models: ModelCapabilities[] = []) {
    for (const model of models) this.register(model);
  }

  register(capabilities: ModelCapabilities): void {
    if (capabilities.contextWindow <= 0) throw new Error(`invalid context window for ${modelKey(capabilities)}`);
    if (capabilities.maxOutputTokens <= 0) throw new Error(`invalid max output tokens for ${modelKey(capabilities)}`);
    this.models.set(modelKey(capabilities), { ...capabilities });
  }

  get(provider: string, model: string): ModelCapabilities | undefined {
    return this.models.get(`${provider}:${model}`);
  }

  list(): ModelCapabilities[] {
    return [...this.models.values()];
  }

  /**
   * Returns capable candidates ordered by explicit preference, then by tier
   * ascending (cheapest capable fallback). Only capabilities that satisfy the
   * requirements are returned, so fallbacks are capability-equivalent.
   */
  candidates(requirements: ModelRequirements = {}): ModelCapabilities[] {
    const capable = this.list().filter((model) => satisfies(model, requirements));
    const preference = new Map((requirements.preferredModels ?? []).map((key, index) => [key, index]));
    return capable.sort((a, b) => {
      const aKey = modelKey(a);
      const bKey = modelKey(b);
      const aPref = preference.get(aKey) ?? preference.get(a.model);
      const bPref = preference.get(bKey) ?? preference.get(b.model);
      if (aPref !== undefined || bPref !== undefined) {
        if (aPref === undefined) return 1;
        if (bPref === undefined) return -1;
        if (aPref !== bPref) return aPref - bPref;
      }
      if (a.tier !== b.tier) return a.tier - b.tier;
      return aKey.localeCompare(bKey);
    });
  }

  require(requirements: ModelRequirements = {}): ModelCapabilities[] {
    const capable = this.candidates(requirements);
    if (capable.length === 0) throw new NoCapableModelError(requirements);
    return capable;
  }
}

export interface ModelRouterConfig {
  taskModels: Record<string, string[]>;
}

/**
 * Maps a task to preferred model keys (`provider:model`) while still requiring
 * the caller's capability constraints.
 */
export class ModelRouter {
  constructor(
    private readonly registry: ModelRegistry,
    private readonly config: ModelRouterConfig = { taskModels: {} },
  ) {}

  candidates(task: string | undefined, requirements: ModelRequirements = {}): ModelCapabilities[] {
    const preferredModels = [
      ...(task ? this.config.taskModels[task] ?? [] : []),
      ...(requirements.preferredModels ?? []),
    ];
    return this.registry.require({ ...requirements, preferredModels });
  }
}

export const DEFAULT_MODEL_CATALOG: ModelCapabilities[] = [
  {
    provider: 'mock',
    model: 'mock-v1',
    contextWindow: 32_000,
    maxOutputTokens: 4_000,
    supportsJson: true,
    supportsTools: true,
    inputCostPer1kMicros: 0,
    outputCostPer1kMicros: 0,
    tier: 0,
  },
  {
    provider: 'openrouter',
    model: 'openai/gpt-4o-mini',
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsJson: true,
    supportsTools: true,
    inputCostPer1kMicros: 150,
    outputCostPer1kMicros: 600,
    tier: 1,
  },
  {
    provider: 'openrouter',
    model: 'google/gemini-1.5-flash',
    contextWindow: 1_000_000,
    maxOutputTokens: 8_192,
    supportsJson: true,
    supportsTools: true,
    inputCostPer1kMicros: 75,
    outputCostPer1kMicros: 300,
    tier: 1,
  },
  {
    provider: 'openrouter',
    model: 'anthropic/claude-3.5-sonnet',
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    supportsJson: true,
    supportsTools: true,
    inputCostPer1kMicros: 3_000,
    outputCostPer1kMicros: 15_000,
    tier: 2,
  },
];
