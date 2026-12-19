import { sanitizeAnalyticsPayload } from './sanitize';
import type {
  AnalyticsClientOptions,
  AnalyticsCollectorEvent,
  AnalyticsConsent,
  AnalyticsEventInput,
  AnalyticsFetch,
  AnalyticsFlushResult,
} from './types';

export function createAnalyticsClient(options: AnalyticsClientOptions) {
  let consent: AnalyticsConsent = { ...(options.consent ?? {}) };
  let queue: AnalyticsCollectorEvent[] = [];
  let flushing: Promise<AnalyticsFlushResult> | null = null;
  const seen = new Set<string>();
  const allowedKeys = options.allowedKeys;
  const maxBatchSize = options.maxBatchSize ?? 20;
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/api/v1/analytics/collector`;

  const setConsent = (next: AnalyticsConsent): void => {
    consent = { ...next };
  };

  const track = (event: AnalyticsEventInput): boolean => {
    const category = event.consentCategory ?? 'analytics';
    if (consent[category] !== true) return false;
    if (seen.has(event.eventId)) return false;
    const queued: AnalyticsCollectorEvent = {
      ...event,
      payload: sanitizeAnalyticsPayload(event.payload, allowedKeys),
      consent: { ...consent },
    };
    queue.push(queued);
    seen.add(event.eventId);
    if (queue.length >= maxBatchSize) void flush();
    return true;
  };

  const flush = async (): Promise<AnalyticsFlushResult> => {
    if (flushing) return flushing;
    if (queue.length === 0) return { sent: 0, status: 204 };
    const fetcher: AnalyticsFetch | undefined = options.fetch ?? (globalThis as { fetch?: AnalyticsFetch }).fetch;
    if (!fetcher) throw new Error('Analytics client requires fetch');
    const batch = queue;
    queue = [];
    flushing = (async () => {
      const authorization = await options.getAuthorization?.();
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-adverse-workspace': options.workspaceId,
          ...(authorization ? { authorization: authorization.startsWith('Bearer ') ? authorization : `Bearer ${authorization}` } : {}),
        },
        body: JSON.stringify({ events: batch }),
      });
      if (response.status < 200 || response.status >= 300) {
        queue = batch.concat(queue);
        const text = await response.text().catch(() => '');
        throw new Error(`Analytics collector rejected batch (${response.status}): ${text}`);
      }
      return { sent: batch.length, status: response.status };
    })();
    try {
      return await flushing;
    } finally {
      flushing = null;
    }
  };

  return {
    track,
    flush,
    setConsent,
    size: () => queue.length,
    clear: () => {
      queue = [];
      seen.clear();
    },
    endpoint,
  };
}
