import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import {
  AppDataSource,
  AuditLog,
  WebhookDelivery,
  WebhookDeliveryStatus,
  WebhookEndpoint,
  WebhookEndpointStatus,
  withWorkspaceContext,
} from '@adverse/database';

export interface DeveloperOutboxEventInput {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
}

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'developer.api_key.created',
  'developer.api_key.revoked',
]);

export async function handleDeveloperOutboxEvent(input: DeveloperOutboxEventInput) {
  if (input.eventType === 'developer.webhook.delivery_requested') {
    return handleWebhookDeliveryRequested(input);
  }
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged' as const, eventType: input.eventType };
  }
  throw new Error(`Unsupported developer outbox event: ${input.eventType}`);
}

export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

async function handleWebhookDeliveryRequested(input: DeveloperOutboxEventInput) {
  const deliveryId = typeof input.payload?.deliveryId === 'string' ? input.payload.deliveryId : input.aggregateId;
  const result = await withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (manager) => {
    const deliveries = manager.getRepository(WebhookDelivery);
    const delivery = await deliveries.findOne({ where: { id: deliveryId, workspaceId: input.workspaceId } });
    if (!delivery) throw new Error('Webhook delivery not found');
    if (delivery.status === WebhookDeliveryStatus.SUCCEEDED || delivery.status === WebhookDeliveryStatus.DEAD_LETTER) {
      return { ok: true, outcome: 'already_processed' as const, deliveryId: delivery.id, status: delivery.status };
    }

    const endpoint = await manager.getRepository(WebhookEndpoint).findOne({
      where: { id: delivery.endpointId, workspaceId: input.workspaceId },
    });
    let error: string | null = null;
    let responseStatus: number | null = null;
    if (!endpoint) {
      error = 'Webhook endpoint not found';
    } else if (endpoint.status !== WebhookEndpointStatus.ACTIVE) {
      error = 'Webhook endpoint is disabled';
    } else {
      const secret = resolveSecret(endpoint.secretRef);
      if (!secret) {
        error = 'Webhook secret is not configured';
      } else {
        const body = JSON.stringify({
          id: delivery.id,
          eventType: delivery.eventType,
          payload: delivery.payload,
          createdAt: delivery.createdAt.toISOString(),
        });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const signature = `v1=${signWebhookPayload(secret, timestamp, body)}`;
        try {
          await assertSafeWebhookUrl(endpoint.url);
          const response = await fetch(endpoint.url, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'user-agent': 'ADVERSE-Webhook/1.0',
              'x-adverse-delivery-id': delivery.id,
              'x-adverse-event-type': delivery.eventType,
              'x-adverse-timestamp': timestamp,
              'x-adverse-signature': signature,
            },
            body,
            redirect: 'error',
            signal: AbortSignal.timeout(Number(process.env.WEBHOOK_TIMEOUT_MS ?? 5000)),
          });
          responseStatus = response.status;
          if (!response.ok) error = `HTTP ${response.status}`;
        } catch (cause) {
          error = cause instanceof Error ? cause.message : String(cause);
        }
      }
    }

    delivery.attempts += 1;
    delivery.responseStatus = responseStatus;
    delivery.lastError = error;
    if (!error) {
      delivery.status = WebhookDeliveryStatus.SUCCEEDED;
      delivery.deliveredAt = new Date();
      delivery.nextAttemptAt = new Date();
    } else if (delivery.attempts >= delivery.maxAttempts) {
      delivery.status = WebhookDeliveryStatus.DEAD_LETTER;
      delivery.nextAttemptAt = new Date();
    } else {
      delivery.status = WebhookDeliveryStatus.PENDING;
      delivery.nextAttemptAt = new Date(Date.now() + Math.min(60_000 * 2 ** (delivery.attempts - 1), 3_600_000));
    }
    const saved = await deliveries.save(delivery);
    await manager.getRepository(AuditLog).insert({
      workspaceId: input.workspaceId,
      actorId: null,
      action: error ? 'developer.webhook.delivery_failed' : 'developer.webhook.delivery_succeeded',
      resourceType: 'webhook_delivery',
      resourceId: saved.id,
      metadata: {
        endpointId: saved.endpointId,
        eventType: saved.eventType,
        attempts: saved.attempts,
        responseStatus: saved.responseStatus,
        error: saved.lastError,
      } as any,
      ipAddress: null,
    });
    if (error && saved.status !== WebhookDeliveryStatus.DEAD_LETTER) {
      return { retry: true as const, error, deliveryId: saved.id, attempts: saved.attempts };
    }
    return {
      ok: true as const,
      outcome: error ? ('dead_letter' as const) : ('delivered' as const),
      deliveryId: saved.id,
      attempts: saved.attempts,
      responseStatus: saved.responseStatus,
    };
  });
  if ('retry' in result && result.retry) throw new Error(`Webhook delivery failed: ${result.error}`);
  return result;
}

function resolveSecret(secretRef: string): string | null {
  if (!secretRef.startsWith('env:')) return null;
  const name = secretRef.slice(4);
  return process.env[name]?.trim() || null;
}

async function assertSafeWebhookUrl(raw: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid webhook URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Webhook URL must use HTTP or HTTPS');
  if (url.username || url.password) throw new Error('Webhook URL must not include credentials');
  const allowPrivate = process.env.WEBHOOK_ALLOW_PRIVATE_URLS === 'true';
  if (!allowPrivate && url.protocol !== 'https:') throw new Error('Webhook URL must use HTTPS');
  if (allowPrivate) return;

  const hostname = url.hostname;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) throw new Error('Webhook URL must not target localhost');
  let addresses: string[];
  if (isIP(hostname)) {
    addresses = [hostname];
  } else {
    addresses = (await lookup(hostname, { all: true })).map((row) => row.address);
  }
  if (addresses.some(isPrivateAddress)) throw new Error('Webhook URL must not target a private network');
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127);
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    return lower === '::' || lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
  }
  return false;
}
