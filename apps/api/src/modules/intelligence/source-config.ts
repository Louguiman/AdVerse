import { BadRequestException } from '@nestjs/common';

export const SIGNAL_SOURCE_TYPES = ['manual', 'mock-search', 'serpapi-search', 'google-trends', 'newsapi'] as const;
export type SignalSourceType = (typeof SIGNAL_SOURCE_TYPES)[number];

export const SERPAPI_ENGINES = ['google', 'google_news'] as const;
export const NEWSAPI_CATEGORIES = ['business', 'entertainment', 'general', 'science', 'sports'] as const;

const ALLOWED_CONFIG_KEYS: Record<SignalSourceType, readonly string[]> = {
  manual: [],
  'mock-search': [],
  'serpapi-search': ['engine'],
  'google-trends': [],
  newsapi: ['category'],
};

const CREDENTIAL_KEY_PATTERN = /api[_-]?key|secret|token|password|credential|authorization/i;

export function validateSignalSourceConfig(provider: string, config?: Record<string, unknown> | null): Record<string, unknown> {
  if (!SIGNAL_SOURCE_TYPES.includes(provider as SignalSourceType)) {
    throw new BadRequestException(`unsupported signal source type: ${provider}`);
  }
  const type = provider as SignalSourceType;
  if (config === undefined || config === null) return {};
  if (typeof config !== 'object' || Array.isArray(config)) {
    throw new BadRequestException('source config must be a plain JSON object');
  }
  const proto: unknown = Object.getPrototypeOf(config);
  if (proto !== Object.prototype && proto !== null) {
    throw new BadRequestException('source config must be a plain JSON object');
  }

  const allowedKeys = ALLOWED_CONFIG_KEYS[type];
  for (const key of Object.keys(config)) {
    if (CREDENTIAL_KEY_PATTERN.test(key)) {
      throw new BadRequestException(`source config must not contain credential field "${key}"; configure secret refs via environment/secret manager`);
    }
    if (!allowedKeys.includes(key)) {
      throw new BadRequestException(`unsupported config key "${key}" for signal source type "${type}"`);
    }
  }

  if (type === 'serpapi-search' && config.engine !== undefined) {
    if (typeof config.engine !== 'string' || !(SERPAPI_ENGINES as readonly string[]).includes(config.engine)) {
      throw new BadRequestException(`unsupported serpapi engine: ${String(config.engine)}`);
    }
  }
  if (type === 'newsapi' && config.category !== undefined) {
    if (typeof config.category !== 'string' || !(NEWSAPI_CATEGORIES as readonly string[]).includes(config.category)) {
      throw new BadRequestException(`unsupported newsapi category: ${String(config.category)}`);
    }
  }

  return { ...config };
}
