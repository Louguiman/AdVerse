export interface TenantOutboxEventInput {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
}

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'tenant.workspace.created',
  'tenant.invitation.accepted',
  'tenant.subscription.changed',
  'tenant.support_ticket.created',
  'tenant.support_ticket.message_added',
  'tenant.support_ticket.status_changed',
]);

export async function handleTenantOutboxEvent(input: TenantOutboxEventInput) {
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged' as const, eventType: input.eventType };
  }
  throw new Error(`Unsupported tenant outbox event: ${input.eventType}`);
}
