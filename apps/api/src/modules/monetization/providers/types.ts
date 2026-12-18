import type { IngestMonetizationEventDto } from '../dto/ingest-monetization-event.dto';
import type { IngestMonetizationWebhookDto } from '../dto/ingest-monetization-webhook.dto';

export interface NormalizedMonetizationEvent {
  payload: Record<string, unknown>;
  error?: string;
}

export interface MonetizationProviderFetchContext {
  windowStart: string;
  windowEnd: string;
  cursor?: string;
}

export interface MonetizationProviderFetchResult {
  events: IngestMonetizationEventDto[];
  cursor?: string;
  adapter: string;
  pending?: boolean;
}

export interface MonetizationProviderAdapter {
  readonly providerKey: string;
  verifyWebhookSignature(input: { secretRef: string | null; dto: IngestMonetizationWebhookDto; signature: string | undefined }): boolean | null;
  normalizeEvent(dto: IngestMonetizationEventDto): NormalizedMonetizationEvent;
  fetchProviderEvents?(input: MonetizationProviderFetchContext): Promise<MonetizationProviderFetchResult>;
}
