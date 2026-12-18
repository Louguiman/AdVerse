import { AppDataSource, MonetizationEvent, MonetizationEventStatus, withWorkspaceContext } from '@adverse/database';

type MonetizationDispatchInput = {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: unknown;
};

type MonetizationDispatchResult = {
  ok: true;
  outcome: 'processed' | 'already_processed' | 'acknowledged';
  eventType: string;
  eventId?: string;
  status?: string;
};

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'monetization.channel_status_changed',
  'monetization.channel_config_versioned',
  'monetization.placement_created',
  'monetization.placement_updated',
  'monetization.assessment_created',
  'monetization.assessment_reviewed',
]);

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export async function handleMonetizationEventIngested(input: { workspaceId: string; eventId: string }): Promise<{ ok: true; eventId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(MonetizationEvent);
    const event = await repo.findOne({ where: { id: input.eventId, workspaceId: input.workspaceId } as any });
    if (!event) throw new Error(`Monetization event not found: ${input.eventId}`);
    if (event.processedAt) return { ok: true as const, eventId: event.id, status: event.status, alreadyProcessed: true };
    if (event.status === MonetizationEventStatus.RECEIVED) event.status = MonetizationEventStatus.NORMALIZED;
    event.processedAt = new Date();
    await repo.save(event);
    return { ok: true as const, eventId: event.id, status: event.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationOutboxEvent(input: MonetizationDispatchInput): Promise<MonetizationDispatchResult> {
  if (input.eventType === 'monetization.event_ingested' || input.eventType === 'monetization.event_reprocessed') {
    const payload = record(input.payload);
    const eventId = stringValue(payload.eventId) ?? input.aggregateId;
    const result = await handleMonetizationEventIngested({ workspaceId: input.workspaceId, eventId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.eventId,
      status: result.status,
    };
  }
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged', eventType: input.eventType };
  }
  throw new Error(`Unsupported monetization outbox event: ${input.eventType}`);
}
