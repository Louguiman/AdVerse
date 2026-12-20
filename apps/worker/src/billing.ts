export interface BillingOutboxEventInput {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
}

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'billing.invoice.finalized',
  'billing.invoice.paid',
  'billing.invoice.voided',
  'billing.payment.failed',
  'billing.dunning.retry_scheduled',
  'billing.dunning.exhausted',
]);

export async function handleBillingOutboxEvent(input: BillingOutboxEventInput) {
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged' as const, eventType: input.eventType };
  }
  throw new Error(`Unsupported billing outbox event: ${input.eventType}`);
}
