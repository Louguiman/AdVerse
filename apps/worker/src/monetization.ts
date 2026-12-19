import { AffiliateCommission, AffiliateConversion, AffiliatePayout, AffiliateSettlementStatus, AppDataSource, AuditLog, MonetizationAttribution, MonetizationAttributionStatus, MonetizationEvent, MonetizationEventStatus, MonetizationPlacement, MonetizationPlacementPolicyStatus, MonetizationPolicyDecision, MonetizationPolicyDecisionStatus, MonetizationProviderAccount, MonetizationSyncRun, MonetizationSyncRunStatus, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { handleFinancePostingCompleted } from './finance';

type MonetizationDispatchInput = {
  eventType: string;
  workspaceId: string;
  aggregateId: string;
  payload?: unknown;
};

type MonetizationDispatchResult = {
  ok: true;
  outcome: 'processed' | 'already_processed' | 'acknowledged' | 'skipped';
  eventType: string;
  eventId?: string;
  status?: string;
  syncRunId?: string;
  decisionId?: string;
  attributionId?: string;
  conversionId?: string;
  payoutId?: string;
  commissionId?: string;
  transactionId?: string;
};

const ACKNOWLEDGED_EVENT_TYPES = new Set([
  'monetization.channel_status_changed',
  'monetization.channel_config_versioned',
  'monetization.placement_created',
  'monetization.placement_updated',
  'monetization.assessment_created',
  'monetization.assessment_reviewed',
  'monetization.attribution_recorded',
  'monetization.affiliate.program_created',
  'monetization.affiliate.account_created',
  'monetization.affiliate.campaign_created',
  'monetization.affiliate.link_created',
  'monetization.affiliate.click_captured',
  'monetization.affiliate.conversion_recorded',
  'monetization.affiliate.payout_recorded',
  'monetization.affiliate.commission_status_changed',
]);

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function placementPolicyStatus(status: MonetizationPolicyDecisionStatus): MonetizationPlacementPolicyStatus {
  if (status === MonetizationPolicyDecisionStatus.ELIGIBLE) return MonetizationPlacementPolicyStatus.ELIGIBLE;
  if (status === MonetizationPolicyDecisionStatus.REVIEW) return MonetizationPlacementPolicyStatus.REVIEW;
  if (status === MonetizationPolicyDecisionStatus.BLOCKED) return MonetizationPlacementPolicyStatus.BLOCKED;
  return MonetizationPlacementPolicyStatus.UNKNOWN;
}

function affiliateSettlementStatus(value: unknown): AffiliateSettlementStatus | null {
  return typeof value === 'string' && (Object.values(AffiliateSettlementStatus) as string[]).includes(value)
    ? (value as AffiliateSettlementStatus)
    : null;
}

function assertAffiliateCommissionTransition(from: AffiliateSettlementStatus, to: AffiliateSettlementStatus) {
  if (from === to) return;
  const allowed: Record<string, AffiliateSettlementStatus[]> = {
    [AffiliateSettlementStatus.PENDING]: [AffiliateSettlementStatus.APPROVED, AffiliateSettlementStatus.REVERSED],
    [AffiliateSettlementStatus.APPROVED]: [AffiliateSettlementStatus.PAID, AffiliateSettlementStatus.REVERSED],
    [AffiliateSettlementStatus.REVERSED]: [AffiliateSettlementStatus.PENDING],
    [AffiliateSettlementStatus.PAID]: [],
  };
  if (!(allowed[from] ?? []).includes(to)) throw new Error(`Invalid affiliate commission transition: ${from} -> ${to}`);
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

export async function handleMonetizationPolicyDecisionRecorded(input: { workspaceId: string; decisionId: string }): Promise<{ ok: true; decisionId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(MonetizationPolicyDecision);
    const decision = await repo.findOne({ where: { id: input.decisionId, workspaceId: input.workspaceId } as any });
    if (!decision) throw new Error(`Monetization policy decision not found: ${input.decisionId}`);
    if (decision.appliedAt) return { ok: true as const, decisionId: decision.id, status: decision.status, alreadyProcessed: true };
    if (decision.subjectType === 'placement') {
      const placementRepo = m.getRepository(MonetizationPlacement);
      const placement = await placementRepo.findOne({ where: { id: decision.subjectId, workspaceId: input.workspaceId } as any });
      if (!placement) throw new Error(`Monetization placement not found: ${decision.subjectId}`);
      placement.policyStatus = placementPolicyStatus(decision.status);
      const savedPlacement = await placementRepo.save(placement);
      await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.placement_updated', aggregateType: 'monetization_placement', aggregateId: savedPlacement.id, payload: { workspaceId: input.workspaceId, placementId: savedPlacement.id, status: savedPlacement.status, policyStatus: savedPlacement.policyStatus, decisionId: decision.id } } as any);
    }
    decision.appliedAt = new Date();
    await repo.save(decision);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.policy_decision_applied', resourceType: 'monetization_policy_decision', resourceId: decision.id, metadata: { subjectType: decision.subjectType, subjectId: decision.subjectId, policyKey: decision.policyKey, status: decision.status, version: decision.version } as any });
    return { ok: true as const, decisionId: decision.id, status: decision.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationAttributionRequested(input: { workspaceId: string; eventId: string }): Promise<{ ok: true; eventId: string; status: string; alreadyProcessed: boolean; skipped?: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const event = await m.getRepository(MonetizationEvent).findOne({ where: { id: input.eventId, workspaceId: input.workspaceId } as any });
    if (!event) throw new Error(`Monetization event not found: ${input.eventId}`);
    if (event.status !== MonetizationEventStatus.NORMALIZED) return { ok: true as const, eventId: event.id, status: 'skipped', alreadyProcessed: false, skipped: true };
    const normalized = record(event.normalizedPayload);
    const raw = record(event.rawPayload);
    const pick = (key: string) => stringValue(normalized[key]) ?? stringValue(raw[key]);
    const assetId = pick('assetId');
    const channelId = pick('channelId');
    const placementId = pick('placementId');
    if (!assetId && !channelId && !placementId) return { ok: true as const, eventId: event.id, status: 'skipped', alreadyProcessed: false, skipped: true };
    const attributionKey = `${event.id}:${assetId ?? ''}:${channelId ?? ''}:${placementId ?? ''}:direct`;
    const repo = m.getRepository(MonetizationAttribution);
    const existing = await repo.findOne({ where: { workspaceId: input.workspaceId, attributionKey } as any });
    if (existing) return { ok: true as const, eventId: event.id, status: existing.status, alreadyProcessed: true };
    const currency = (pick('currency') ?? 'XXX').slice(0, 3).toUpperCase() || 'XXX';
    const row = await repo.save({
      workspaceId: input.workspaceId,
      eventId: event.id,
      assetId,
      channelId,
      placementId,
      attributionKey,
      attributionType: 'direct',
      amount: pick('amount') ?? '0',
      currency,
      confidence: '1.0000',
      status: event.signatureValid === false ? MonetizationAttributionStatus.PENDING : MonetizationAttributionStatus.CONFIRMED,
      source: 'event',
      metadata: { providerKey: event.providerKey, eventType: event.eventType, providerEventId: event.providerEventId, signatureValid: event.signatureValid },
      createdBy: null,
      postedAt: null,
    } as any);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.attribution_recorded', resourceType: 'monetization_attribution', resourceId: row.id, metadata: { eventId: event.id, status: row.status, assetId, channelId, placementId } as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.attribution_recorded', aggregateType: 'monetization_attribution', aggregateId: row.id, payload: { workspaceId: input.workspaceId, attributionId: row.id, eventId: event.id, status: row.status } } as any);
    return { ok: true as const, eventId: event.id, status: row.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationPostingRequested(input: { workspaceId: string; attributionId: string }): Promise<{ ok: true; attributionId: string; status: string; alreadyProcessed: boolean; skipped?: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(MonetizationAttribution);
    const attribution = await repo.findOne({ where: { id: input.attributionId, workspaceId: input.workspaceId } as any });
    if (!attribution) throw new Error(`Monetization attribution not found: ${input.attributionId}`);
    if (attribution.status === MonetizationAttributionStatus.POSTED || attribution.postedAt) return { ok: true as const, attributionId: attribution.id, status: attribution.status, alreadyProcessed: true };
    if (attribution.status === MonetizationAttributionStatus.REJECTED) return { ok: true as const, attributionId: attribution.id, status: attribution.status, alreadyProcessed: false, skipped: true };
    attribution.status = MonetizationAttributionStatus.POSTED;
    attribution.postedAt = new Date();
    const saved = await repo.save(attribution);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.attribution_posted', resourceType: 'monetization_attribution', resourceId: saved.id, metadata: { eventId: saved.eventId, amount: saved.amount, currency: saved.currency, postedAt: saved.postedAt?.toISOString() ?? null } as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.posting_completed', aggregateType: 'monetization_attribution', aggregateId: saved.id, payload: { workspaceId: input.workspaceId, attributionId: saved.id, eventId: saved.eventId, status: saved.status } } as any);
    return { ok: true as const, attributionId: saved.id, status: saved.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationReconciliationRequested(input: { workspaceId: string; assetId?: string | null; windowStart?: string | null; windowEnd?: string | null }): Promise<{ ok: true; status: string; examined: number }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const end = input.windowEnd ? new Date(input.windowEnd) : new Date();
  const start = input.windowStart ? new Date(input.windowStart) : new Date(end.getTime() - 24 * 60 * 60 * 1000);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start.getTime() > end.getTime()) throw new Error('Invalid reconciliation window');
  const params: string[] = [input.workspaceId, start.toISOString(), end.toISOString()];
  const assetClause = input.assetId ? ` AND (e.normalized_payload ->> 'assetId') = $4` : '';
  if (input.assetId) params.push(input.assetId);
  const rows = await withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, (m) => m.query(`SELECT e.id FROM monetization_events e WHERE e.workspace_id = $1 AND e.status = 'normalized' AND e.received_at >= $2 AND e.received_at <= $3${assetClause} AND NOT EXISTS (SELECT 1 FROM monetization_attributions a WHERE a.workspace_id = e.workspace_id AND a.event_id = e.id) ORDER BY e.received_at ASC LIMIT 100`, params));
  for (const row of rows as Array<{ id: string }>) {
    await handleMonetizationAttributionRequested({ workspaceId: input.workspaceId, eventId: row.id });
  }
  await withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, (m) => m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.reconciliation_completed', resourceType: 'monetization_reconciliation', resourceId: input.assetId ?? input.workspaceId, metadata: { assetId: input.assetId ?? null, windowStart: start.toISOString(), windowEnd: end.toISOString(), examined: rows.length } as any }));
  return { ok: true as const, status: 'completed', examined: rows.length };
}

export async function handleAffiliateConversionReceived(input: { workspaceId: string; conversionId: string }): Promise<{ ok: true; conversionId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(AffiliateConversion);
    const conversion = await repo.findOne({ where: { id: input.conversionId, workspaceId: input.workspaceId } as any });
    if (!conversion) throw new Error(`Affiliate conversion not found: ${input.conversionId}`);
    if (conversion.processedAt) return { ok: true as const, conversionId: conversion.id, status: conversion.status, alreadyProcessed: true };
    conversion.processedAt = new Date();
    const saved = await repo.save(conversion);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.affiliate.conversion_recorded', resourceType: 'affiliate_conversion', resourceId: saved.id, metadata: { linkId: saved.linkId, providerKey: saved.providerKey, providerTxId: saved.providerTxId, amount: saved.amount, currency: saved.currency } as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.affiliate.conversion_recorded', aggregateType: 'affiliate_conversion', aggregateId: saved.id, payload: { workspaceId: input.workspaceId, conversionId: saved.id, linkId: saved.linkId, status: saved.status } } as any);
    return { ok: true as const, conversionId: saved.id, status: saved.status, alreadyProcessed: false };
  });
}

export async function handleAffiliatePayoutReported(input: { workspaceId: string; payoutId: string }): Promise<{ ok: true; payoutId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(AffiliatePayout);
    const payout = await repo.findOne({ where: { id: input.payoutId, workspaceId: input.workspaceId } as any });
    if (!payout) throw new Error(`Affiliate payout not found: ${input.payoutId}`);
    if (payout.processedAt) return { ok: true as const, payoutId: payout.id, status: payout.status, alreadyProcessed: true };
    payout.processedAt = new Date();
    const saved = await repo.save(payout);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.affiliate.payout_recorded', resourceType: 'affiliate_payout', resourceId: saved.id, metadata: { accountId: saved.accountId, providerKey: saved.providerKey, providerTxId: saved.providerTxId, amount: saved.amount, currency: saved.currency } as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.affiliate.payout_recorded', aggregateType: 'affiliate_payout', aggregateId: saved.id, payload: { workspaceId: input.workspaceId, payoutId: saved.id, accountId: saved.accountId, status: saved.status } } as any);
    return { ok: true as const, payoutId: saved.id, status: saved.status, alreadyProcessed: false };
  });
}

export async function handleAffiliateCommissionStatusRequested(input: { workspaceId: string; commissionId: string; status: AffiliateSettlementStatus; reason?: string | null }): Promise<{ ok: true; commissionId: string; status: string; alreadyProcessed: boolean }> {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const repo = m.getRepository(AffiliateCommission);
    const commission = await repo.findOne({ where: { id: input.commissionId, workspaceId: input.workspaceId } as any });
    if (!commission) throw new Error(`Affiliate commission not found: ${input.commissionId}`);
    if (commission.status === input.status) return { ok: true as const, commissionId: commission.id, status: commission.status, alreadyProcessed: true };
    const from = commission.status;
    assertAffiliateCommissionTransition(from, input.status);
    const now = new Date();
    commission.status = input.status;
    if (input.status === AffiliateSettlementStatus.APPROVED) commission.approvedAt = now;
    if (input.status === AffiliateSettlementStatus.REVERSED) commission.reversedAt = now;
    if (input.status === AffiliateSettlementStatus.PAID) commission.paidAt = now;
    if (input.status === AffiliateSettlementStatus.PENDING) {
      commission.approvedAt = null;
      commission.reversedAt = null;
      commission.paidAt = null;
    }
    commission.metadata = { ...(commission.metadata ?? {}), lastStatusChange: { from, to: input.status, reason: input.reason ?? null, at: now.toISOString() } };
    const saved = await repo.save(commission);
    await m.getRepository(AuditLog).insert({ workspaceId: input.workspaceId, actorId: null, action: 'monetization.affiliate.commission_status_changed', resourceType: 'affiliate_commission', resourceId: saved.id, metadata: { from, to: saved.status, reason: input.reason ?? null } as any });
    await m.getRepository(OutboxEvent).insert({ workspaceId: input.workspaceId, eventType: 'monetization.affiliate.commission_status_changed', aggregateType: 'affiliate_commission', aggregateId: saved.id, payload: { workspaceId: input.workspaceId, commissionId: saved.id, from, to: saved.status } } as any);
    return { ok: true as const, commissionId: saved.id, status: saved.status, alreadyProcessed: false };
  });
}

export async function handleMonetizationOutboxEvent(input: MonetizationDispatchInput): Promise<MonetizationDispatchResult> {
  if (input.eventType === 'monetization.policy_decision_recorded') {
    const payload = record(input.payload);
    const decisionId = stringValue(payload.decisionId) ?? input.aggregateId;
    const result = await handleMonetizationPolicyDecisionRecorded({ workspaceId: input.workspaceId, decisionId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.decisionId,
      status: result.status,
      decisionId: result.decisionId,
    };
  }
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
  if (input.eventType === 'monetization.attribution_requested') {
    const payload = record(input.payload);
    const eventId = stringValue(payload.eventId) ?? input.aggregateId;
    const result = await handleMonetizationAttributionRequested({ workspaceId: input.workspaceId, eventId });
    return {
      ok: true,
      outcome: result.skipped ? 'skipped' : result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.eventId,
      status: result.status,
    };
  }
  if (input.eventType === 'monetization.posting_requested') {
    const payload = record(input.payload);
    const attributionId = stringValue(payload.attributionId) ?? input.aggregateId;
    const result = await handleMonetizationPostingRequested({ workspaceId: input.workspaceId, attributionId });
    return {
      ok: true,
      outcome: result.skipped ? 'skipped' : result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.attributionId,
      status: result.status,
      attributionId: result.attributionId,
    };
  }
  if (input.eventType === 'monetization.posting_completed') {
    const payload = record(input.payload);
    const attributionId = stringValue(payload.attributionId) ?? input.aggregateId;
    const result = await handleFinancePostingCompleted({ workspaceId: input.workspaceId, attributionId });
    return {
      ok: true,
      outcome: result.alreadyProcessed ? 'already_processed' : 'processed',
      eventType: input.eventType,
      eventId: result.transactionId,
      status: result.status,
      attributionId: result.attributionId,
      transactionId: result.transactionId,
    };
  }
  if (input.eventType === 'monetization.reconciliation_requested') {
    const payload = record(input.payload);
    const result = await handleMonetizationReconciliationRequested({
      workspaceId: input.workspaceId,
      assetId: stringValue(payload.assetId),
      windowStart: stringValue(payload.windowStart),
      windowEnd: stringValue(payload.windowEnd),
    });
    return { ok: true, outcome: 'processed', eventType: input.eventType, status: result.status };
  }
  if (input.eventType === 'monetization.affiliate.conversion_received') {
    const payload = record(input.payload);
    const conversionId = stringValue(payload.conversionId) ?? input.aggregateId;
    const result = await handleAffiliateConversionReceived({ workspaceId: input.workspaceId, conversionId });
    return { ok: true, outcome: result.alreadyProcessed ? 'already_processed' : 'processed', eventType: input.eventType, eventId: result.conversionId, status: result.status, conversionId: result.conversionId };
  }
  if (input.eventType === 'monetization.affiliate.payout_reported') {
    const payload = record(input.payload);
    const payoutId = stringValue(payload.payoutId) ?? input.aggregateId;
    const result = await handleAffiliatePayoutReported({ workspaceId: input.workspaceId, payoutId });
    return { ok: true, outcome: result.alreadyProcessed ? 'already_processed' : 'processed', eventType: input.eventType, eventId: result.payoutId, status: result.status, payoutId: result.payoutId };
  }
  if (input.eventType === 'monetization.affiliate.commission_status_requested') {
    const payload = record(input.payload);
    const commissionId = stringValue(payload.commissionId) ?? input.aggregateId;
    const status = affiliateSettlementStatus(payload.status);
    if (!status) throw new Error(`Invalid affiliate commission status: ${String(payload.status)}`);
    const result = await handleAffiliateCommissionStatusRequested({ workspaceId: input.workspaceId, commissionId, status, reason: stringValue(payload.reason) });
    return { ok: true, outcome: result.alreadyProcessed ? 'already_processed' : 'processed', eventType: input.eventType, eventId: result.commissionId, status: result.status, commissionId: result.commissionId };
  }
  if (ACKNOWLEDGED_EVENT_TYPES.has(input.eventType)) {
    return { ok: true, outcome: 'acknowledged', eventType: input.eventType };
  }
  throw new Error(`Unsupported monetization outbox event: ${input.eventType}`);
}
