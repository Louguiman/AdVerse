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
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged' as const, eventType: input.eventType };
  }
  throw new Error(`Unsupported developer outbox event: ${input.eventType}`);
}
