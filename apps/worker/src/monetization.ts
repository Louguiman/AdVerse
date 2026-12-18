import { AppDataSource, AuditLog, MonetizationEvent, MonetizationEventStatus, MonetizationProviderAccount, MonetizationSyncRun, MonetizationSyncRunStatus, withWorkspaceContext } from '@adverse/database';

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
  syncRunId?: string;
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

export async function handleMonetizationSyncRequested(input: { workspaceId: string; syncRunId: string }): Promise<{ ok: true; syncRunId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(MonetizationSyncRun);
    const run = await repo.findOne({ where: { id: input.syncRunId, workspaceId: input.workspaceId } as any });
    if (!run) throw new Error(`Monetization sync run not found: ${input.syncRunId}`);
    if (run.status !== MonetizationSyncRunStatus.REQUESTED || run.startedAt) {
      return { ok: true as const, syncRunId: run.id, status: run.status, alreadyProcessed: true };
    }
    run.status = MonetizationSyncRunStatus.RUNNING;
    run.startedAt = new Date();
    await repo.save(run);
    const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: run.providerAccountId, workspaceId: input.workspaceId } as any });
    if (!account) {
      run.status = MonetizationSyncRunStatus.FAILED;
      run.errorMessage = 'Provider account not found';
      run.finishedAt = new Date();
      await repo.save(run);
      return { ok: true as const, syncRunId: run.id, status: run.status, alreadyProcessed: false };
    }
    run.status = MonetizationSyncRunStatus.SUCCEEDED;
    run.lastCursorAt = run.windowEnd;
    run.finishedAt = new Date();
    run.metadata = { ...(run.metadata ?? {}), adapter: 'pending', eventsReceived: 0, eventsIngested: 0, eventsDeduped: 0, completedAt: run.finishedAt.toISOString() };
    const saved = await repo.save(run);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.sync_completed', resourceType: 'monetization_sync_run', resourceId: saved.id, metadata: { providerAccountId: saved.providerAccountId, providerKey: saved.providerKey, adapter: 'pending', eventsReceived: 0 } as any });
    return { ok: true as const, syncRunId: saved.id, status: saved.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationOutboxEvent(input: MonetizationDispatchInput): Promise<MonetizationDispatchResult> {
  if (input.eventType === 'monetization.sync_requested') {
    const payload = record(input.payload);
    const syncRunId = stringValue(payload.syncRunId) ?? input.aggregateId;
    const result = await handleMonetizationSyncRequested({ workspaceId: input.workspaceId, syncRunId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.syncRunId,
      status: result.status,
      syncRunId: result.syncRunId,
    };
  }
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
