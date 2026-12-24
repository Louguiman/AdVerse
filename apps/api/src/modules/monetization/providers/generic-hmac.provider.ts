import { createHmac, timingSafeEqual } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { resolveSecretRef } from '@adverse/secrets';
import type { IngestMonetizationEventDto } from '../dto/ingest-monetization-event.dto';
import type { IngestMonetizationWebhookDto } from '../dto/ingest-monetization-webhook.dto';
import type { MonetizationProviderAdapter, MonetizationProviderFetchContext, MonetizationProviderFetchResult, NormalizedMonetizationEvent } from './types';

export class GenericHmacMonetizationProvider implements MonetizationProviderAdapter {
  constructor(public readonly providerKey: string = 'generic-hmac') {}

  verifyWebhookSignature(input: { secretRef: string | null; dto: IngestMonetizationWebhookDto; signature: string | undefined }): boolean | null {
    const { secretRef, dto, signature } = input;
    if (!secretRef) return null;
    const scheme = secretRef.slice(0, secretRef.indexOf(':'));
    if (scheme !== 'env' && scheme !== 'file') return null;
    const secret = resolveSecretRef(secretRef);
    if (!secret) {
      throw new BadRequestException(
        scheme === 'env'
          ? `Webhook secret env var is not configured: ${secretRef.slice(4)}`
          : `Webhook secret file ref is not configured: ${secretRef.slice(5)}`,
      );
    }
    if (!signature) return false;
    const body = JSON.stringify({ providerEventId: dto.providerEventId, eventType: dto.eventType, payload: dto.payload });
    const expected = createHmac('sha256', secret).update(body).digest('hex');
    const provided = signature.replace(/^sha256=/, '');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(provided, 'hex');
    if (a.length !== b.length || b.length === 0) return false;
    return timingSafeEqual(a, b);
  }

  normalizeEvent(dto: IngestMonetizationEventDto): NormalizedMonetizationEvent {
    const payload = dto.payload ?? {};
    const amountRaw = payload.amount ?? payload.value ?? payload.revenue ?? null;
    let amount: string | null = null;
    if (amountRaw != null) {
      if (typeof amountRaw === 'number') {
        if (!Number.isFinite(amountRaw)) return { payload: { providerKey: dto.providerKey, eventType: dto.eventType }, error: 'Invalid amount/value in payload' };
        amount = String(amountRaw);
      } else if (typeof amountRaw === 'string' && /^-?\d+(\.\d+)?$/.test(amountRaw.trim())) {
        amount = amountRaw.trim();
      } else {
        return { payload: { providerKey: dto.providerKey, eventType: dto.eventType }, error: 'Invalid amount/value in payload' };
      }
    }
    return {
      payload: {
        providerKey: dto.providerKey,
        eventType: dto.eventType,
        providerAccountId: dto.providerAccountId ?? null,
        assetId: typeof payload.assetId === 'string' ? payload.assetId : null,
        channelId: typeof payload.channelId === 'string' ? payload.channelId : null,
        externalRef: typeof payload.externalRef === 'string' ? payload.externalRef : typeof payload.id === 'string' ? payload.id : null,
        amount,
        currency: typeof payload.currency === 'string' ? payload.currency.toUpperCase() : null,
        occurredAt: typeof payload.occurredAt === 'string' ? payload.occurredAt : null,
        source: 'provider_webhook',
      },
    };
  }

  async fetchProviderEvents(input: MonetizationProviderFetchContext): Promise<MonetizationProviderFetchResult> {
    return { events: [], cursor: input.windowEnd, adapter: this.providerKey, pending: true };
  }
}
