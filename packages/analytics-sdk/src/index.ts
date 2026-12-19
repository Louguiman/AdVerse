export const name = '@adverse/analytics-sdk';
export { createAnalyticsClient } from './client';
export { sanitizeAnalyticsPayload, DEFAULT_ANALYTICS_ALLOWED_KEYS } from './sanitize';
export type {
  AnalyticsClientOptions,
  AnalyticsConsent,
  AnalyticsCollectorEvent,
  AnalyticsEventInput,
  AnalyticsFetch,
  AnalyticsFetchInit,
  AnalyticsFetchResponse,
  AnalyticsFlushResult,
  AnalyticsPayload,
} from './types';
