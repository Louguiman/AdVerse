import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource, MonetizationAttribution, MonetizationAttributionStatus, MonetizationEvent, MonetizationEventStatus, MonetizationPolicyDecision, MonetizationPolicyDecisionStatus, MonetizationProviderAccount, MonetizationProviderAccountStatus, MonetizationSyncRun, MonetizationSyncRunStatus, withWorkspaceContext } from '@adverse/database';
import { handleMonetizationOutboxEvent } from './monetization';

async function insertWorkspace(slug: string): Promise<string> {
  const workspaceId = randomUUID();
  await AppDataSource.query(`INSERT INTO workspaces (id,name,slug,type,status,settings) VALUES ($1,$2,$3,'internal','active','{}'::jsonb)`, [workspaceId, `Mon ${slug}`, slug]);
  return workspaceId;
}

async function main() {
  if (!AppDataSource.isInitialized) await AppDataSource.initialize();
  const workspaceId = await insertWorkspace(`mon-${randomUUID().slice(0, 8)}`);
  try {
    const eventId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationEvent).insert({
        id: eventId,
        workspaceId,
        providerKey: 'adsense',
        providerAccountId: null,
        providerEventId: `evt-${eventId.slice(0, 8)}`,
        eventType: 'payout.reported',
        status: MonetizationEventStatus.RECEIVED,
        signatureValid: null,
        rawPayload: { amount: '1.00' },
        normalizedPayload: { amount: '1.00', currency: 'USD' },
        errorMessage: null,
        receivedAt: new Date(),
        processedAt: null,
      } as any);
    });

    const first = await handleMonetizationOutboxEvent({
      eventType: 'monetization.event_ingested',
      workspaceId,
      aggregateId: eventId,
      payload: { workspaceId, eventId },
    });
    assert.equal(first.ok, true);
    assert.equal(first.outcome, 'processed');
    const second = await handleMonetizationOutboxEvent({
      eventType: 'monetization.event_reprocessed',
      workspaceId,
      aggregateId: eventId,
      payload: { workspaceId, eventId },
    });
    assert.equal(second.outcome, 'already_processed');

    const row = (await AppDataSource.query(`SELECT status, processed_at FROM monetization_events WHERE id=$1`, [eventId]))[0] as { status: string; processed_at: Date | null };
    assert.equal(row.status, 'normalized');
    assert.ok(row.processed_at);

    const providerAccountId = randomUUID();
    const syncRunId = randomUUID();
    const windowStart = new Date(Date.now() - 60 * 60 * 1000);
    const windowEnd = new Date();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationProviderAccount).insert({
        id: providerAccountId,
        workspaceId,
        providerKey: 'adsense',
        name: 'Spec AdSense',
        status: MonetizationProviderAccountStatus.CONNECTED,
        secretRef: null,
        config: {},
        metadata: {},
        createdBy: null,
        deletedAt: null,
      } as any);
      await m.getRepository(MonetizationSyncRun).insert({
        id: syncRunId,
        workspaceId,
        providerAccountId,
        providerKey: 'adsense',
        idempotencyKey: `${providerAccountId}:spec`,
        windowStart,
        windowEnd,
        status: MonetizationSyncRunStatus.REQUESTED,
        lastCursorAt: null,
        eventsReceived: 0,
        eventsIngested: 0,
        eventsDeduped: 0,
        errorMessage: null,
        requestedBy: null,
        requestedEventId: randomUUID(),
        startedAt: null,
        finishedAt: null,
        metadata: {},
      } as any);
    });
    const syncFirst = await handleMonetizationOutboxEvent({
      eventType: 'monetization.sync_requested',
      workspaceId,
      aggregateId: syncRunId,
      payload: { workspaceId, syncRunId },
    });
    assert.equal(syncFirst.outcome, 'processed');
    assert.equal(syncFirst.status, 'succeeded');
    assert.equal(syncFirst.syncRunId, syncRunId);
    const syncSecond = await handleMonetizationOutboxEvent({
      eventType: 'monetization.sync_requested',
      workspaceId,
      aggregateId: syncRunId,
      payload: { workspaceId, syncRunId },
    });
    assert.equal(syncSecond.outcome, 'already_processed');
    const syncRow = (await AppDataSource.query(`SELECT status, last_cursor_at, events_received FROM monetization_sync_runs WHERE id=$1`, [syncRunId]))[0] as { status: string; last_cursor_at: Date | null; events_received: number };
    assert.equal(syncRow.status, 'succeeded');
    assert.ok(syncRow.last_cursor_at);
    assert.equal(syncRow.events_received, 0);

    const decisionId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationPolicyDecision).insert({
        id: decisionId,
        workspaceId,
        subjectType: 'asset',
        subjectId: randomUUID(),
        policyKey: 'policy-spec',
        status: MonetizationPolicyDecisionStatus.REVIEW,
        reason: null,
        evidence: {},
        version: 1,
        evaluatedAt: new Date(),
        expiresAt: null,
        decidedBy: null,
        recordedEventId: randomUUID(),
        appliedAt: null,
      } as any);
    });
    const decisionFirst = await handleMonetizationOutboxEvent({
      eventType: 'monetization.policy_decision_recorded',
      workspaceId,
      aggregateId: decisionId,
      payload: { workspaceId, decisionId },
    });
    assert.equal(decisionFirst.outcome, 'processed');
    assert.equal(decisionFirst.status, 'review');
    assert.equal(decisionFirst.decisionId, decisionId);
    const decisionSecond = await handleMonetizationOutboxEvent({
      eventType: 'monetization.policy_decision_recorded',
      workspaceId,
      aggregateId: decisionId,
      payload: { workspaceId, decisionId },
    });
    assert.equal(decisionSecond.outcome, 'already_processed');
    const decisionRow = (await AppDataSource.query(`SELECT status, applied_at FROM monetization_policy_decisions WHERE id=$1`, [decisionId]))[0] as { status: string; applied_at: Date | null };
    assert.equal(decisionRow.status, 'review');
    assert.ok(decisionRow.applied_at);

    const attributionId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationAttribution).insert({
        id: attributionId,
        workspaceId,
        eventId,
        assetId: null,
        channelId: null,
        placementId: null,
        attributionKey: `spec-${attributionId}`,
        attributionType: 'direct',
        amount: '2.5000',
        currency: 'USD',
        confidence: '1.0000',
        status: MonetizationAttributionStatus.CONFIRMED,
        source: 'spec',
        metadata: {},
        createdBy: null,
        postedAt: null,
      } as any);
    });
    const postingFirst = await handleMonetizationOutboxEvent({
      eventType: 'monetization.posting_requested',
      workspaceId,
      aggregateId: attributionId,
      payload: { workspaceId, attributionId },
    });
    assert.equal(postingFirst.outcome, 'processed');
    assert.equal(postingFirst.status, 'posted');
    assert.equal(postingFirst.attributionId, attributionId);
    const postingSecond = await handleMonetizationOutboxEvent({
      eventType: 'monetization.posting_requested',
      workspaceId,
      aggregateId: attributionId,
      payload: { workspaceId, attributionId },
    });
    assert.equal(postingSecond.outcome, 'already_processed');
    const postingRow = (await AppDataSource.query(`SELECT status, posted_at FROM monetization_attributions WHERE id=$1`, [attributionId]))[0] as { status: string; posted_at: Date | null };
    assert.equal(postingRow.status, 'posted');
    assert.ok(postingRow.posted_at);

    const reconciliationEventId = randomUUID();
    await withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
      await m.getRepository(MonetizationEvent).insert({
        id: reconciliationEventId,
        workspaceId,
        providerKey: 'adsense',
        providerAccountId: null,
        providerEventId: `recon-${reconciliationEventId.slice(0, 8)}`,
        eventType: 'payout.reported',
        status: MonetizationEventStatus.NORMALIZED,
        signatureValid: true,
        rawPayload: { amount: '3.00' },
        normalizedPayload: { amount: '3.00', currency: 'USD' },
        errorMessage: null,
        receivedAt: new Date(),
        processedAt: null,
      } as any);
    });
    const reconciliation = await handleMonetizationOutboxEvent({
      eventType: 'monetization.reconciliation_requested',
      workspaceId,
      aggregateId: workspaceId,
      payload: { workspaceId, windowStart: new Date(Date.now() - 60 * 60 * 1000).toISOString(), windowEnd: new Date().toISOString() },
    });
    assert.equal(reconciliation.outcome, 'processed');
    assert.equal(reconciliation.status, 'completed');

    for (const eventType of [
      'monetization.attribution_recorded',
      'monetization.posting_completed',
      'monetization.channel_status_changed',
      'monetization.channel_config_versioned',
      'monetization.placement_created',
      'monetization.placement_updated',
      'monetization.assessment_created',
      'monetization.assessment_reviewed',
    ]) {
      const result = await handleMonetizationOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.ok, true);
      assert.equal(result.outcome, 'acknowledged');
      assert.equal(result.eventType, eventType);
    }

    await assert.rejects(
      handleMonetizationOutboxEvent({ eventType: 'monetization.unknown', workspaceId, aggregateId: randomUUID(), payload: {} }),
      /Unsupported monetization outbox event/,
    );
    console.log('monetization worker spec: OK');
  } finally {
    await AppDataSource.query('DELETE FROM workspaces WHERE id=$1', [workspaceId]);
    await AppDataSource.destroy();
  }
}

void main().catch((err) => { console.error(err); process.exit(1); });
