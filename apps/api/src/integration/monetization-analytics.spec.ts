import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppDataSource, withWorkspaceContext } from '@adverse/database';
import { handleMonetizationOutboxEvent } from '../../../worker/src/monetization';
import { handleAnalyticsOutboxEvent } from '../../../worker/src/analytics';
import { bootstrapOwner, createSeededWorkspace, req, startIntegrationApp } from './harness';

async function main() {
  const { base, close } = await startIntegrationApp();
  const ds = AppDataSource.isInitialized ? AppDataSource : await AppDataSource.initialize();
  try {
    const owner = await bootstrapOwner(base);
    const authz = owner.authz;
    const workspaceId = owner.workspaceId;
    const portfolio = await req(base, '/api/v1/portfolios', {
      method: 'POST',
      headers: authz,
      body: JSON.stringify({ name: 'Monetization Portfolio', slug: `mon-portfolio-${Date.now()}`, description: 'integration test' }),
    });
    assert.equal(portfolio.status, 201);
    const portfolioBody = portfolio.body as { id: string };
    const other = await createSeededWorkspace(base, 'owner', 'Mon Other');
    const authz2 = other.authz;
    const analyst = await createSeededWorkspace(base, 'analyst', 'Mon Analyst');
    const analystAuthz = analyst.authz;
    // monetization foundation (workspace-scoped, permission-gated, recommendation != activation)
    const monAsset = await req(base, '/api/v1/assets', { method:'POST', headers: authz, body: JSON.stringify({ portfolioId: portfolioBody.id, name:'Monetized Asset', slug:`monetized-${Date.now()}`, type:'blog' }) });
    assert.equal(monAsset.status, 201);
    const monAssetBody = monAsset.body as { id: string };
    const monProfile = await req(base, '/api/v1/monetization/profiles', { method:'POST', headers: authz, body: JSON.stringify({ key:`ads-default-${Date.now()}`, name:'Ads Default', scoringVersion:'v1' }) });
    assert.equal(monProfile.status, 201);
    const monProfileBody = monProfile.body as { id: string; status: string };
    assert.equal(monProfileBody.status, 'draft');
    const monProvider = await req(base, '/api/v1/monetization/provider-accounts', { method:'POST', headers: authz, body: JSON.stringify({ providerKey:'adsense', name:'AdSense Main', secretRef:'vault://adsense/main' }) });
    assert.equal(monProvider.status, 201);
    const monProviderBody = monProvider.body as { id: string; providerKey: string; secretRef: string | null };
    assert.equal(monProviderBody.providerKey, 'adsense');
    assert.equal(monProviderBody.secretRef, 'vault://adsense/main');
    const syncWindowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const syncWindowEnd = new Date().toISOString();
    const syncReq = await req(base, `/api/v1/monetization/provider-accounts/${monProviderBody.id}/sync`, { method:'POST', headers: authz, body: JSON.stringify({ windowStart: syncWindowStart, windowEnd: syncWindowEnd }) });
    assert.equal(syncReq.status, 202);
    const syncBody = syncReq.body as { deduped: boolean; syncRun: { id: string; status: string; providerKey: string }; eventId: string };
    assert.equal(syncBody.deduped, false);
    assert.equal(syncBody.syncRun.status, 'requested');
    assert.equal(syncBody.syncRun.providerKey, 'adsense');
    assert.ok(syncBody.eventId);
    const syncDup = await req(base, `/api/v1/monetization/provider-accounts/${monProviderBody.id}/sync`, { method:'POST', headers: authz, body: JSON.stringify({ windowStart: syncWindowStart, windowEnd: syncWindowEnd }) });
    assert.equal(syncDup.status, 202);
    const syncDupBody = syncDup.body as { deduped: boolean; syncRun: { id: string }; eventId: string };
    assert.equal(syncDupBody.deduped, true);
    assert.equal(syncDupBody.syncRun.id, syncBody.syncRun.id);
    assert.equal(syncDupBody.eventId, syncBody.eventId);
    const syncList = await req(base, `/api/v1/monetization/sync-runs?providerAccountId=${monProviderBody.id}`, { headers: authz });
    assert.equal(syncList.status, 200);
    assert.equal(((syncList.body as Array<{ id: string }>).filter((r) => r.id === syncBody.syncRun.id).length), 1);
    const syncOutbox = (await ds.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='monetization_sync_run' AND aggregate_id=$2 ORDER BY created_at ASC`, [workspaceId, syncBody.syncRun.id])) as Array<{ event_type: string }>;
    assert.deepEqual(syncOutbox.map((r) => r.event_type), ['monetization.sync_requested']);
    assert.equal((await req(base, `/api/v1/monetization/provider-accounts/${monProviderBody.id}/sync`, { method:'POST', headers: authz2, body: JSON.stringify({ windowStart: syncWindowStart, windowEnd: syncWindowEnd }) })).status, 404);
    const crossSyncList = await req(base, `/api/v1/monetization/sync-runs?providerAccountId=${monProviderBody.id}`, { headers: authz2 });
    assert.equal(crossSyncList.status, 200);
    assert.equal(((crossSyncList.body as unknown[]).length), 0);
    assert.equal((await req(base, `/api/v1/monetization/provider-accounts/${monProviderBody.id}/sync`, { method:'POST', headers: analystAuthz, body: JSON.stringify({ windowStart: syncWindowStart, windowEnd: syncWindowEnd }) })).status, 403);
    assert.equal((await req(base, `/api/v1/monetization/provider-accounts/${monProviderBody.id}/sync`, { method:'POST', headers: authz, body: JSON.stringify({ windowStart: syncWindowEnd, windowEnd: syncWindowStart }) })).status, 400);
    const monChannel = await req(base, '/api/v1/monetization/channels', { method:'POST', headers: authz, body: JSON.stringify({ assetId: monAssetBody.id, key:`ads-home-${Date.now()}`, name:'Home Ads', kind:'ads', providerKey:'adsense' }) });
    assert.equal(monChannel.status, 201);
    const monChannelBody = monChannel.body as { id: string; status: string; assetId: string | null };
    assert.equal(monChannelBody.status, 'draft');
    assert.equal(monChannelBody.assetId, monAssetBody.id);
    const monAssessment = await req(base, '/api/v1/monetization/assessments', { method:'POST', headers: authz, body: JSON.stringify({ assetId: monAssetBody.id, profileId: monProfileBody.id, score: 72.5 }) });
    assert.equal(monAssessment.status, 201);
    const monAssessmentBody = monAssessment.body as { status: string; recommendation: { activation?: string; suggestedChannels?: string[] } };
    assert.equal(monAssessmentBody.status, 'draft');
    assert.equal(monAssessmentBody.recommendation.activation, 'manual_approval_required');
    assert.ok(Array.isArray(monAssessmentBody.recommendation.suggestedChannels));

    const monReview = await req(base, `/api/v1/monetization/assessments/${(monAssessment.body as any).id}/review`, { method:'POST', headers: authz, body: JSON.stringify({ status:'recommended', note:'good fit' }) });
    assert.equal(monReview.status, 201);
    assert.equal((monReview.body as { status: string }).status, 'recommended');
    const monApprove = await req(base, `/api/v1/monetization/assessments/${(monAssessment.body as any).id}/review`, { method:'POST', headers: authz, body: JSON.stringify({ status:'approved' }) });
    assert.equal(monApprove.status, 201);
    assert.equal((monApprove.body as { status: string }).status, 'approved');

    const monActivateBad = await req(base, `/api/v1/monetization/channels/${monChannelBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active' }) });
    assert.equal(monActivateBad.status, 400);
    const monActivate = await req(base, `/api/v1/monetization/channels/${monChannelBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active', approvedAssessmentId: (monAssessment.body as any).id, reason:'approved by ops' }) });
    assert.equal(monActivate.status, 201);
    assert.equal((monActivate.body as { status: string }).status, 'active');
    const monChannels = await req(base, `/api/v1/monetization/channels?assetId=${monAssetBody.id}`, { headers: authz });
    assert.equal(monChannels.status, 200);
    assert.ok((monChannels.body as Array<{ id: string }>).some((c) => c.id === monChannelBody.id));
    const monConfig = await req(base, `/api/v1/monetization/channels/${monChannelBody.id}/configurations`, { method:'POST', headers: authz, body: JSON.stringify({ providerAccountId: monProviderBody.id, status:'draft', config:{ placement:'home_hero', slot:'home-hero-1', position:'hero', format:'banner', requiresConsent:true } }) });
    assert.equal(monConfig.status, 201);
    const monConfigBody = monConfig.body as { version: number; channelId: string };
    assert.equal(monConfigBody.version, 2);
    assert.equal(monConfigBody.channelId, monChannelBody.id);
    const monConfigs = await req(base, `/api/v1/monetization/channels/${monChannelBody.id}/configurations`, { headers: authz });
    assert.equal(monConfigs.status, 200);
    assert.ok(((monConfigs.body as Array<{ version: number }>).some((c) => c.version === 2)));
    // analyst can read monetization but cannot manage
    assert.equal((await req(base, '/api/v1/monetization/channels', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/monetization/channels', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`nope-${Date.now()}`, name:'Nope', kind:'ads' }) })).status, 403);
    // cross-workspace isolation
    assert.equal((await req(base, '/api/v1/monetization/channels', { headers: authz2 })).status, 200);
    assert.equal(((await req(base, '/api/v1/monetization/channels', { headers: authz2 })).body as unknown[]).length, 0);
    // P5.2 provider ingestion: idempotent + normalized + auditable + isolated
    const eventId = `evt-${Date.now()}`;
    const ingest = await req(base, '/api/v1/monetization/events/ingest', { method:'POST', headers: authz, body: JSON.stringify({ providerKey:'adsense', providerAccountId: monProviderBody.id, providerEventId:eventId, eventType:'payout.reported', signatureValid:true, payload:{ assetId: monAssetBody.id, channelId: monChannelBody.id, amount:'12.50', currency:'usd', externalRef:'payout-1' } }) });
    assert.equal(ingest.status, 201);
    const ingestBody = ingest.body as { deduped: boolean; event: { id: string; status: string; processedAt: string | null; normalizedPayload: { amount: string; currency: string; assetId: string } } };
    assert.equal(ingestBody.deduped, false);
    assert.equal(ingestBody.event.status, 'normalized');
    assert.equal(ingestBody.event.processedAt, null);
    assert.equal(ingestBody.event.normalizedPayload.amount, '12.50');
    assert.equal(ingestBody.event.normalizedPayload.currency, 'USD');
    assert.equal(ingestBody.event.normalizedPayload.assetId, monAssetBody.id);
    const ingestDup = await req(base, '/api/v1/monetization/events/ingest', { method:'POST', headers: authz, body: JSON.stringify({ providerKey:'adsense', providerEventId:eventId, eventType:'payout.reported', payload:{ assetId: monAssetBody.id, amount:'12.50', currency:'usd' } }) });
    assert.equal(ingestDup.status, 201);
    assert.equal((ingestDup.body as { deduped: boolean; event: { id: string } }).deduped, true);
    assert.equal((ingestDup.body as { deduped: boolean; event: { id: string } }).event.id, ingestBody.event.id);
    const events = await req(base, `/api/v1/monetization/events?assetId=${monAssetBody.id}`, { headers: authz });
    assert.equal(events.status, 200);
    const eventsBody = events.body as Array<{ providerEventId: string }>;
    assert.equal(eventsBody.filter((e) => e.providerEventId === eventId).length, 1);
    const eventRows = (await ds.query(`SELECT id FROM monetization_events WHERE workspace_id=$1 AND provider_event_id=$2`, [workspaceId, eventId])) as Array<{ id: string }>;
    assert.equal(eventRows.length, 1);
    const eventOutbox = (await ds.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='monetization_event' AND aggregate_id=$2 ORDER BY created_at ASC`, [workspaceId, eventRows[0].id])) as Array<{ event_type: string }>;
    assert.deepEqual(eventOutbox.map((r) => r.event_type), ['monetization.event_ingested']);
    assert.equal((await req(base, '/api/v1/monetization/events', { headers: authz2 })).status, 200);
    assert.equal(((await req(base, '/api/v1/monetization/events', { headers: authz2 })).body as unknown[]).length, 0);
    const badIngest = await req(base, '/api/v1/monetization/events/ingest', { method:'POST', headers: authz, body: JSON.stringify({ providerKey:'adsense', providerEventId:`bad-${Date.now()}`, eventType:'payout.reported', payload:{ amount: {} } }) });
    assert.equal(badIngest.status, 201);
    assert.equal((badIngest.body as { event: { status: string; errorMessage: string | null } }).event.status, 'failed');

    // signed webhook ingestion (provider-account secretRef=env:..., HMAC SHA256 over canonical body)
    process.env.MONETIZATION_WEBHOOK_SECRET_TEST = 'test-secret';
    const signedProvider = await req(base, '/api/v1/monetization/provider-accounts', { method:'POST', headers: authz, body: JSON.stringify({ providerKey:'partner-webhook', name:'Partner Webhook', secretRef:'env:MONETIZATION_WEBHOOK_SECRET_TEST' }) });
    assert.equal(signedProvider.status, 201);
    const signedProviderBody = signedProvider.body as { id: string };
    const webhookPayload = { assetId: monAssetBody.id, amount:'5.00', currency:'usd', externalRef:'wh-1' };
    const webhookEventId = `wh-evt-${Date.now()}`;
    const canonical = JSON.stringify({ providerEventId: webhookEventId, eventType: 'payout.reported', payload: webhookPayload });
    const goodSig = (await import('node:crypto')).createHmac('sha256', 'test-secret').update(canonical).digest('hex');
    const badSigRes = await req(base, '/api/v1/monetization/webhooks/partner-webhook', { method:'POST', headers: { ...authz, 'x-adverse-signature': 'deadbeef' }, body: JSON.stringify({ providerAccountId: signedProviderBody.id, providerEventId: webhookEventId, eventType:'payout.reported', payload: webhookPayload }) });
    assert.equal(badSigRes.status, 400);
    const webhookRes = await req(base, '/api/v1/monetization/webhooks/partner-webhook', { method:'POST', headers: { ...authz, 'x-adverse-signature': goodSig }, body: JSON.stringify({ providerAccountId: signedProviderBody.id, providerEventId: webhookEventId, eventType:'payout.reported', payload: webhookPayload }) });
    assert.equal(webhookRes.status, 201);
    const webhookBody = webhookRes.body as { deduped: boolean; event: { status: string; signatureValid: boolean | null; normalizedPayload: { amount: string } } };
    assert.equal(webhookBody.deduped, false);
    assert.equal(webhookBody.event.status, 'normalized');
    assert.equal(webhookBody.event.signatureValid, true);
    assert.equal(webhookBody.event.normalizedPayload.amount, '5.00');
    const reprocess = await req(base, `/api/v1/monetization/events/${(webhookBody as any).event.id}/reprocess`, { method:'POST', headers: authz });
    assert.equal(reprocess.status, 201);
    const reprocessBody = reprocess.body as { status: string; processedAt: string | null };
    assert.equal(reprocessBody.status, 'normalized');
    assert.equal(reprocessBody.processedAt, null);

    // P5.2 attribution + posting + reconciliation: worker applies queued money events idempotently
    const attributionRequest = await req(base, `/api/v1/monetization/events/${ingestBody.event.id}/attribute`, { method:'POST', headers: authz });
    assert.equal(attributionRequest.status, 202);
    assert.equal((attributionRequest.body as { deduped: boolean }).deduped, false);
    const attributionRequestDup = await req(base, `/api/v1/monetization/events/${ingestBody.event.id}/attribute`, { method:'POST', headers: authz });
    assert.equal((attributionRequestDup.body as { deduped: boolean }).deduped, true);
    const attributionApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.attribution_requested', workspaceId, aggregateId: ingestBody.event.id, payload: { workspaceId, eventId: ingestBody.event.id } });
    assert.equal(attributionApplied.outcome, 'processed');
    assert.equal(attributionApplied.status, 'confirmed');
    const attributionAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.attribution_requested', workspaceId, aggregateId: ingestBody.event.id, payload: { workspaceId, eventId: ingestBody.event.id } });
    assert.equal(attributionAppliedAgain.outcome, 'already_processed');
    const attributions = await req(base, `/api/v1/monetization/attributions?eventId=${ingestBody.event.id}`, { headers: authz });
    assert.equal(attributions.status, 200);
    const attributionBody = (attributions.body as Array<{ id: string; amount: string; currency: string; status: string; assetId: string }>);
    assert.equal(attributionBody.length, 1);
    assert.equal(attributionBody[0].amount, '12.5000');
    assert.equal(attributionBody[0].currency, 'USD');
    assert.equal(attributionBody[0].status, 'confirmed');
    assert.equal(attributionBody[0].assetId, monAssetBody.id);
    assert.equal(((await req(base, `/api/v1/monetization/attributions?eventId=${ingestBody.event.id}`, { headers: authz2 })).body as unknown[]).length, 0);
    assert.equal((await req(base, `/api/v1/monetization/events/${ingestBody.event.id}/attribute`, { method:'POST', headers: authz2 })).status, 404);

    const postingRequest = await req(base, `/api/v1/monetization/attributions/${attributionBody[0].id}/post`, { method:'POST', headers: authz });
    assert.equal(postingRequest.status, 202);
    assert.equal((postingRequest.body as { deduped: boolean }).deduped, false);
    const postingApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.posting_requested', workspaceId, aggregateId: attributionBody[0].id, payload: { workspaceId, attributionId: attributionBody[0].id } });
    assert.equal(postingApplied.outcome, 'processed');
    assert.equal(postingApplied.status, 'posted');
    const postingAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.posting_requested', workspaceId, aggregateId: attributionBody[0].id, payload: { workspaceId, attributionId: attributionBody[0].id } });
    assert.equal(postingAppliedAgain.outcome, 'already_processed');
    const postedAttribution = (await ds.query(`SELECT status, posted_at FROM monetization_attributions WHERE id=$1`, [attributionBody[0].id])) as Array<{ status: string; posted_at: Date | null }>;
    assert.equal(postedAttribution[0].status, 'posted');
    assert.ok(postedAttribution[0].posted_at);
    const ledgerPosting = await handleMonetizationOutboxEvent({ eventType:'monetization.posting_completed', workspaceId, aggregateId: attributionBody[0].id, payload: { workspaceId, attributionId: attributionBody[0].id } });
    assert.equal(ledgerPosting.outcome, 'processed');
    assert.ok(ledgerPosting.transactionId);
    assert.equal(ledgerPosting.status, 'posted');
    const ledgerPostingAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.posting_completed', workspaceId, aggregateId: attributionBody[0].id, payload: { workspaceId, attributionId: attributionBody[0].id } });
    assert.equal(ledgerPostingAgain.outcome, 'already_processed');
    assert.equal(ledgerPostingAgain.transactionId, ledgerPosting.transactionId);

    const reconWindow = { windowStart: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), windowEnd: new Date().toISOString() };
    const reconReport = await req(base, `/api/v1/monetization/reconciliation?assetId=${monAssetBody.id}&windowStart=${encodeURIComponent(reconWindow.windowStart)}&windowEnd=${encodeURIComponent(reconWindow.windowEnd)}`, { headers: authz });
    assert.equal(reconReport.status, 200);
    const reconBody = reconReport.body as { events: { byStatus: Record<string, number> }; attributions: { byStatus: Record<string, number>; amountByCurrency: Array<{ currency: string; amount: string }> }; syncRuns: { byStatus: unknown[] } };
    assert.ok((reconBody.events.byStatus.normalized ?? 0) >= 1);
    assert.ok((reconBody.attributions.byStatus.posted ?? 0) >= 1);
    assert.ok(reconBody.attributions.amountByCurrency.some((r) => r.currency === 'USD' && Number(r.amount) >= 12.5));
    assert.ok(Array.isArray(reconBody.syncRuns.byStatus));
    const reconRequest = await req(base, '/api/v1/monetization/reconciliation/requests', { method:'POST', headers: authz, body: JSON.stringify({ ...reconWindow }) });
    assert.equal(reconRequest.status, 202);
    assert.equal((reconRequest.body as { deduped: boolean }).deduped, false);
    const reconRequestDup = await req(base, '/api/v1/monetization/reconciliation/requests', { method:'POST', headers: authz, body: JSON.stringify({ ...reconWindow }) });
    assert.equal((reconRequestDup.body as { deduped: boolean }).deduped, true);
    const reconApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.reconciliation_requested', workspaceId, aggregateId: workspaceId, payload: { workspaceId, ...reconWindow } });
    assert.equal(reconApplied.outcome, 'processed');
    assert.equal(reconApplied.status, 'completed');

    // P5.3: active ad placement exposed by public resolver (publisher renders consent-gated slot)
    const monDomain = await req(base, `/api/v1/assets/${monAssetBody.id}/domains`, { method:'POST', headers: authz, body: JSON.stringify({ hostname: `mon-${Date.now()}.example.test`, domainType:'primary', isPrimary:true }) });
    assert.equal(monDomain.status, 201);
    const monDomainBody = monDomain.body as { id: string; hostname: string };
    assert.equal((await req(base, `/api/v1/domains/${monDomainBody.id}/verify`, { method:'POST', headers: authz })).status, 201);
    assert.equal((await req(base, `/api/v1/assets/${monAssetBody.id}/config-versions`, { method:'POST', headers: authz, body: JSON.stringify({ config:{ hero:'monetized' } }) })).status, 201);
    assert.equal((await req(base, `/api/v1/assets/${monAssetBody.id}/pages`, { method:'POST', headers: authz, body: JSON.stringify({ slug:'home', title:'Home', pageType:'home', status:'published', content:{ blocks:[{type:'hero',title:'Monetized'}] } }) })).status, 201);
    assert.equal((await req(base, `/api/v1/assets/${monAssetBody.id}/publish`, { method:'POST', headers: authz })).status, 201);
    const monPlacement = await req(base, '/api/v1/monetization/placements', { method:'POST', headers: authz, body: JSON.stringify({ assetId: monAssetBody.id, channelId: monChannelBody.id, key:`adsense-eligible-${Date.now()}`, providerKey:'adsense', slot:'home-hero-1', format:'banner', position:'hero', reportingUnit:'home-hero-1', status:'active', requiresConsent:true }) });
    assert.equal(monPlacement.status, 201);
    const monPlacementBody = monPlacement.body as { id: string; reportingUnit: string };
    assert.equal(monPlacementBody.reportingUnit, 'home-hero-1');
    const eligibility = await req(base, `/api/v1/monetization/placements/${monPlacementBody.id}/eligibility`, { method:'POST', headers: authz, body: JSON.stringify({ recordDecision:true }) });
    assert.equal(eligibility.status, 200);
    const eligibilityBody = eligibility.body as { eligible: boolean; status: string; checks: Array<{ key: string; passed: boolean }>; decision: { id: string; status: string }; eventId: string };
    assert.equal(eligibilityBody.eligible, true);
    assert.equal(eligibilityBody.status, 'eligible');
    assert.ok(eligibilityBody.checks.every((check) => check.passed));
    assert.equal(eligibilityBody.decision.status, 'eligible');
    const eligibilityApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.policy_decision_recorded', workspaceId, aggregateId: eligibilityBody.decision.id, payload: { workspaceId, decisionId: eligibilityBody.decision.id } });
    assert.equal(eligibilityApplied.outcome, 'processed');
    const monResolved = await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(monDomainBody.hostname)}`);
    assert.equal(monResolved.status, 200);
    const monResolvedBody = monResolved.body as { monetization?: { placements?: Array<{ key: string; slot: string; position: string; requiresConsent: boolean; policyStatus?: string; reportingUnit?: string; provider?: string }> } };
    assert.equal(monResolvedBody.monetization?.placements?.length, 1);
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.slot, 'home-hero-1');
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.position, 'hero');
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.requiresConsent, true);
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.policyStatus, 'eligible');
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.reportingUnit, 'home-hero-1');
    assert.equal(monResolvedBody.monetization?.placements?.[0]?.provider, 'adsense');
    const policyPlacement = await req(base, '/api/v1/monetization/placements', { method:'POST', headers: authz, body: JSON.stringify({ assetId: monAssetBody.id, channelId: monChannelBody.id, key:`policy-${Date.now()}`, providerKey:'adsense', slot:'policy-slot', position:'footer', status:'draft' }) });
    assert.equal(policyPlacement.status, 201);
    const policyPlacementBody = policyPlacement.body as { id: string; policyStatus: string };
    assert.equal(policyPlacementBody.policyStatus, 'unknown');
    const decisionEvaluatedAt = new Date().toISOString();
    const decisionReq = await req(base, '/api/v1/monetization/policy-decisions', { method:'POST', headers: authz, body: JSON.stringify({ subjectType:'placement', subjectId: policyPlacementBody.id, policyKey:'adsense-policy', status:'blocked', reason:'manual review', evidence:{ source:'integration-spec' }, evaluatedAt: decisionEvaluatedAt }) });
    assert.equal(decisionReq.status, 201);
    const decisionBody = decisionReq.body as { deduped: boolean; decision: { id: string; status: string; version: number; appliedAt: string | null }; eventId: string };
    assert.equal(decisionBody.deduped, false);
    assert.equal(decisionBody.decision.status, 'blocked');
    assert.equal(decisionBody.decision.version, 1);
    assert.ok(decisionBody.eventId);
    const decisionDup = await req(base, '/api/v1/monetization/policy-decisions', { method:'POST', headers: authz, body: JSON.stringify({ subjectType:'placement', subjectId: policyPlacementBody.id, policyKey:'adsense-policy', status:'eligible', evaluatedAt: decisionEvaluatedAt }) });
    assert.equal(decisionDup.status, 201);
    const decisionDupBody = decisionDup.body as { deduped: boolean; decision: { id: string }; eventId: string };
    assert.equal(decisionDupBody.deduped, true);
    assert.equal(decisionDupBody.decision.id, decisionBody.decision.id);
    assert.equal(decisionDupBody.eventId, decisionBody.eventId);
    const decisionOutbox = (await ds.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='monetization_policy_decision' AND aggregate_id=$2 ORDER BY created_at ASC`, [workspaceId, decisionBody.decision.id])) as Array<{ event_type: string }>;
    assert.deepEqual(decisionOutbox.map((r) => r.event_type), ['monetization.policy_decision_recorded']);
    const decisionApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.policy_decision_recorded', workspaceId, aggregateId: decisionBody.decision.id, payload: { workspaceId, decisionId: decisionBody.decision.id, subjectType:'placement', subjectId: policyPlacementBody.id, status:'blocked' } });
    assert.equal(decisionApplied.outcome, 'processed');
    assert.equal(decisionApplied.status, 'blocked');
    const placementRow = (await ds.query(`SELECT policy_status FROM monetization_placements WHERE id=$1`, [policyPlacementBody.id])) as Array<{ policy_status: string }>;
    assert.equal(placementRow[0].policy_status, 'blocked');
    const decisionAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.policy_decision_recorded', workspaceId, aggregateId: decisionBody.decision.id, payload: { workspaceId, decisionId: decisionBody.decision.id } });
    assert.equal(decisionAppliedAgain.outcome, 'already_processed');
    const decisionList = await req(base, `/api/v1/monetization/policy-decisions?subjectType=placement&subjectId=${policyPlacementBody.id}`, { headers: authz });
    assert.equal(decisionList.status, 200);
    assert.equal(((decisionList.body as Array<{ id: string }>).filter((d) => d.id === decisionBody.decision.id).length), 1);
    assert.equal((await req(base, '/api/v1/monetization/policy-decisions', { method:'POST', headers: authz2, body: JSON.stringify({ subjectType:'placement', subjectId: policyPlacementBody.id, policyKey:'adsense-policy', status:'eligible' }) })).status, 404);
    const crossDecisionList = await req(base, `/api/v1/monetization/policy-decisions?subjectId=${policyPlacementBody.id}`, { headers: authz2 });
    assert.equal(crossDecisionList.status, 200);
    assert.equal(((crossDecisionList.body as unknown[]).length), 0);
    assert.equal((await req(base, '/api/v1/monetization/policy-decisions', { method:'POST', headers: analystAuthz, body: JSON.stringify({ subjectType:'placement', subjectId: policyPlacementBody.id, policyKey:'adsense-policy', status:'eligible' }) })).status, 403);
    assert.equal((await req(base, '/api/v1/monetization/policy-decisions', { method:'POST', headers: authz, body: JSON.stringify({ subjectType:'invalid', subjectId: policyPlacementBody.id, policyKey:'adsense-policy', status:'eligible' }) })).status, 400);

    // P5.4: affiliate links, click capture, conversion/commission, payout webhook, and settlement lifecycle
    const affiliateProviderKey = 'partner-webhook';
    const affiliateProgram = await req(base, '/api/v1/monetization/affiliate/programs', { method:'POST', headers: authz, body: JSON.stringify({ providerKey: affiliateProviderKey, externalProgramId:`affiliate-program-${Date.now()}`, name:'Partner Program', status:'active' }) });
    assert.equal(affiliateProgram.status, 201);
    const affiliateProgramBody = affiliateProgram.body as { id: string };
    const affiliateAccount = await req(base, '/api/v1/monetization/affiliate/accounts', { method:'POST', headers: authz, body: JSON.stringify({ programId: affiliateProgramBody.id, providerAccountId: signedProviderBody.id, name:'Partner Account', status:'active' }) });
    assert.equal(affiliateAccount.status, 201);
    const affiliateAccountBody = affiliateAccount.body as { id: string };
    const affiliateCampaign = await req(base, '/api/v1/monetization/affiliate/campaigns', { method:'POST', headers: authz, body: JSON.stringify({ programId: affiliateProgramBody.id, accountId: affiliateAccountBody.id, key:`partner-campaign-${Date.now()}`, name:'Partner Campaign', status:'active' }) });
    assert.equal(affiliateCampaign.status, 201);
    const affiliateCampaignBody = affiliateCampaign.body as { id: string };
    const affiliateToken = `affiliate-token-${Date.now()}`;
    const affiliateLink = await req(base, '/api/v1/monetization/affiliate/links', { method:'POST', headers: authz, body: JSON.stringify({ campaignId: affiliateCampaignBody.id, assetId: monAssetBody.id, key:`partner-link-${Date.now()}`, token:affiliateToken, destinationUrl:'https://example.test/product', disclosureText:'Advertising disclosure: this link is affiliate.', requiresDisclosure:true, rel:'nofollow sponsored', status:'active', commissionRate:'0.10' }) });
    assert.equal(affiliateLink.status, 201);
    const affiliateLinkBody = affiliateLink.body as { id: string; token: string; disclosureText: string };
    assert.equal(affiliateLinkBody.token, affiliateToken);
    const affiliateLinks = await req(base, `/api/v1/monetization/affiliate/links?assetId=${monAssetBody.id}`, { headers: authz });
    assert.equal(affiliateLinks.status, 200);
    assert.ok((affiliateLinks.body as Array<{ id: string }>).some((link) => link.id === affiliateLinkBody.id));
    const redirectResponse = await fetch(`${base}/api/v1/public/go/${affiliateToken}`, { redirect:'manual', headers:{ 'user-agent':'integration-spec' } });
    assert.equal(redirectResponse.status, 302);
    const redirectLocation = redirectResponse.headers.get('location') ?? '';
    assert.ok(redirectLocation.startsWith('https://example.test/product?'));
    const affiliateClickId = new URL(redirectLocation).searchParams.get('adverse_click_id');
    assert.ok(affiliateClickId);
    const affiliateResolved = await req(base, `/api/v1/public/site/resolve?host=${encodeURIComponent(monDomainBody.hostname)}`);
    assert.equal(affiliateResolved.status, 200);
    const affiliateResolvedBody = affiliateResolved.body as { monetization?: { affiliate?: { defaultDisclosure?: string; links?: Array<{ token: string; disclosureText: string; requiresDisclosure: boolean; rel: string }> } } };
    assert.ok(affiliateResolvedBody.monetization?.affiliate?.defaultDisclosure);
    assert.equal(affiliateResolvedBody.monetization?.affiliate?.links?.length, 1);
    assert.equal(affiliateResolvedBody.monetization?.affiliate?.links?.[0]?.token, affiliateToken);
    assert.equal(affiliateResolvedBody.monetization?.affiliate?.links?.[0]?.disclosureText, affiliateLinkBody.disclosureText);
    assert.equal(affiliateResolvedBody.monetization?.affiliate?.links?.[0]?.requiresDisclosure, true);

    const affiliateConversionPayload = { providerKey: affiliateProviderKey, providerTxId:`affiliate-tx-${Date.now()}`, linkToken:affiliateToken, clickId:affiliateClickId, amount:'20.00', currency:'usd', commissionRate:'0.10', payload:{ source:'integration-spec' } };
    const affiliateConversion = await req(base, '/api/v1/monetization/affiliate/conversions', { method:'POST', headers: authz, body: JSON.stringify(affiliateConversionPayload) });
    assert.equal(affiliateConversion.status, 201);
    const affiliateConversionBody = affiliateConversion.body as { deduped: boolean; conversion: { id: string; status: string; currency: string }; commission: { id: string; amount: string; currency: string } };
    assert.equal(affiliateConversionBody.deduped, false);
    assert.equal(affiliateConversionBody.conversion.status, 'pending');
    assert.equal(affiliateConversionBody.conversion.currency, 'USD');
    assert.equal(Number(affiliateConversionBody.commission.amount), 2);
    assert.equal(affiliateConversionBody.commission.currency, 'USD');
    const affiliateConversionDup = await req(base, '/api/v1/monetization/affiliate/conversions', { method:'POST', headers: authz, body: JSON.stringify(affiliateConversionPayload) });
    assert.equal(affiliateConversionDup.status, 201);
    assert.equal((affiliateConversionDup.body as { deduped: boolean; conversion: { id: string } }).deduped, true);
    assert.equal((affiliateConversionDup.body as { conversion: { id: string } }).conversion.id, affiliateConversionBody.conversion.id);
    const affiliateConversionApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.conversion_received', workspaceId, aggregateId: affiliateConversionBody.conversion.id, payload: { workspaceId, conversionId: affiliateConversionBody.conversion.id } });
    assert.equal(affiliateConversionApplied.outcome, 'processed');
    assert.equal(affiliateConversionApplied.conversionId, affiliateConversionBody.conversion.id);
    const affiliateConversionAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.conversion_received', workspaceId, aggregateId: affiliateConversionBody.conversion.id, payload: { workspaceId, conversionId: affiliateConversionBody.conversion.id } });
    assert.equal(affiliateConversionAppliedAgain.outcome, 'already_processed');
    const affiliateConversionRow = (await ds.query(`SELECT processed_at FROM affiliate_conversions WHERE id=$1`, [affiliateConversionBody.conversion.id])) as Array<{ processed_at: Date | null }>;
    assert.ok(affiliateConversionRow[0].processed_at);
    const affiliateConversionOutbox = (await ds.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND aggregate_type='affiliate_conversion' AND aggregate_id=$2 ORDER BY created_at ASC`, [workspaceId, affiliateConversionBody.conversion.id])) as Array<{ event_type: string }>;
    assert.deepEqual(affiliateConversionOutbox.map((row) => row.event_type), ['monetization.affiliate.conversion_received', 'monetization.affiliate.conversion_recorded']);

    const affiliatePayoutEventId = `affiliate-payout-event-${Date.now()}`;
    const affiliatePayoutPayload = { accountId: affiliateAccountBody.id, providerTxId:`affiliate-payout-${Date.now()}`, amount:'5.00', currency:'usd', periodStart:new Date(Date.now() - 86400000).toISOString(), periodEnd:new Date().toISOString() };
    const affiliatePayoutCanonical = JSON.stringify({ providerEventId: affiliatePayoutEventId, eventType:'affiliate.payout.reported', payload: affiliatePayoutPayload });
    const affiliatePayoutSignature = (await import('node:crypto')).createHmac('sha256', 'test-secret').update(affiliatePayoutCanonical).digest('hex');
    const affiliateWebhookBad = await req(base, '/api/v1/monetization/affiliate/webhooks/partner-webhook', { method:'POST', headers: { ...authz, 'x-adverse-signature':'deadbeef' }, body: JSON.stringify({ providerAccountId: signedProviderBody.id, providerEventId: affiliatePayoutEventId, eventType:'affiliate.payout.reported', payload: affiliatePayoutPayload }) });
    assert.equal(affiliateWebhookBad.status, 400);
    const affiliateWebhook = await req(base, '/api/v1/monetization/affiliate/webhooks/partner-webhook', { method:'POST', headers: { ...authz, 'x-adverse-signature':affiliatePayoutSignature }, body: JSON.stringify({ providerAccountId: signedProviderBody.id, providerEventId: affiliatePayoutEventId, eventType:'affiliate.payout.reported', payload: affiliatePayoutPayload }) });
    assert.equal(affiliateWebhook.status, 201);
    const affiliateWebhookBody = affiliateWebhook.body as { kind: string; deduped: boolean; payout: { id: string; status: string; currency: string } };
    assert.equal(affiliateWebhookBody.kind, 'payout');
    assert.equal(affiliateWebhookBody.deduped, false);
    assert.equal(affiliateWebhookBody.payout.status, 'pending');
    assert.equal(affiliateWebhookBody.payout.currency, 'USD');
    const affiliatePayoutApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.payout_reported', workspaceId, aggregateId: affiliateWebhookBody.payout.id, payload: { workspaceId, payoutId: affiliateWebhookBody.payout.id } });
    assert.equal(affiliatePayoutApplied.outcome, 'processed');
    const affiliatePayoutAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.payout_reported', workspaceId, aggregateId: affiliateWebhookBody.payout.id, payload: { workspaceId, payoutId: affiliateWebhookBody.payout.id } });
    assert.equal(affiliatePayoutAppliedAgain.outcome, 'already_processed');
    const affiliatePayoutRow = (await ds.query(`SELECT processed_at FROM affiliate_payouts WHERE id=$1`, [affiliateWebhookBody.payout.id])) as Array<{ processed_at: Date | null }>;
    assert.ok(affiliatePayoutRow[0].processed_at);

    const affiliateStatusRequest = await req(base, `/api/v1/monetization/affiliate/commissions/${affiliateConversionBody.commission.id}/status`, { method:'PATCH', headers: authz, body: JSON.stringify({ status:'approved', reason:'manual approval' }) });
    assert.equal(affiliateStatusRequest.status, 202);
    assert.equal((affiliateStatusRequest.body as { deduped: boolean }).deduped, false);
    const affiliateStatusApplied = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.commission_status_requested', workspaceId, aggregateId: affiliateConversionBody.commission.id, payload: { workspaceId, commissionId: affiliateConversionBody.commission.id, status:'approved', reason:'manual approval' } });
    assert.equal(affiliateStatusApplied.outcome, 'processed');
    assert.equal(affiliateStatusApplied.status, 'approved');
    const affiliateStatusAppliedAgain = await handleMonetizationOutboxEvent({ eventType:'monetization.affiliate.commission_status_requested', workspaceId, aggregateId: affiliateConversionBody.commission.id, payload: { workspaceId, commissionId: affiliateConversionBody.commission.id, status:'approved' } });
    assert.equal(affiliateStatusAppliedAgain.outcome, 'already_processed');
    const affiliateCommissionRow = (await ds.query(`SELECT status, approved_at FROM affiliate_commissions WHERE id=$1`, [affiliateConversionBody.commission.id])) as Array<{ status: string; approved_at: Date | null }>;
    assert.equal(affiliateCommissionRow[0].status, 'approved');
    assert.ok(affiliateCommissionRow[0].approved_at);
    const affiliateStatusDup = await req(base, `/api/v1/monetization/affiliate/commissions/${affiliateConversionBody.commission.id}/status`, { method:'PATCH', headers: authz, body: JSON.stringify({ status:'approved' }) });
    assert.equal((affiliateStatusDup.body as { deduped: boolean }).deduped, true);
    assert.equal((await req(base, '/api/v1/monetization/affiliate/programs', { headers: authz2 })).status, 200);
    assert.equal(((await req(base, '/api/v1/monetization/affiliate/programs', { headers: authz2 })).body as unknown[]).length, 0);
    assert.equal((await req(base, '/api/v1/monetization/affiliate/conversions', { method:'POST', headers: authz2, body: JSON.stringify(affiliateConversionPayload) })).status, 404);
    assert.equal((await req(base, '/api/v1/monetization/affiliate/programs', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/monetization/affiliate/programs', { method:'POST', headers: analystAuthz, body: JSON.stringify({ providerKey:'unauthorized', externalProgramId:'unauthorized', name:'Unauthorized' }) })).status, 403);

    // P5.5: immutable finance ledger, recognition lifecycle, versioned cost allocations, profitability
    const financeSuffix = Date.now();
    const financeAr = await req(base, '/api/v1/finance/accounts', { method:'POST', headers: authz, body: JSON.stringify({ code:`ar-${financeSuffix}`, name:'Integration Receivable', type:'asset', currency:'USD' }) });
    assert.equal(financeAr.status, 201);
    const financeArBody = financeAr.body as { id: string };
    const financeRevenue = await req(base, '/api/v1/finance/accounts', { method:'POST', headers: authz, body: JSON.stringify({ code:`revenue-${financeSuffix}`, name:'Integration Revenue', type:'revenue', currency:'USD' }) });
    assert.equal(financeRevenue.status, 201);
    const financeRevenueBody = financeRevenue.body as { id: string };
    const financeExpense = await req(base, '/api/v1/finance/accounts', { method:'POST', headers: authz, body: JSON.stringify({ code:`expense-${financeSuffix}`, name:'Integration Expense', type:'expense', currency:'USD' }) });
    assert.equal(financeExpense.status, 201);
    const financeExpenseBody = financeExpense.body as { id: string };

    const financeTransaction = await req(base, '/api/v1/finance/transactions', { method:'POST', headers: authz, body: JSON.stringify({
      transactionKey:`finance-tx-${financeSuffix}`, description:'Integration revenue', currency:'USD',
      entries:[
        { accountId:financeArBody.id, side:'debit', amount:'12.3456', currency:'USD', recognitionStatus:'confirmed', assetId:monAssetBody.id },
        { accountId:financeRevenueBody.id, side:'credit', amount:'12.3456', currency:'USD', recognitionStatus:'confirmed', assetId:monAssetBody.id },
      ],
    }) });
    assert.equal(financeTransaction.status, 201);
    const financeTransactionBody = financeTransaction.body as { id: string; entries: Array<{ id: string; side: string }> };
    const financeRevenueEntry = financeTransactionBody.entries.find((entry) => entry.side === 'credit');
    assert.ok(financeRevenueEntry);
    const unbalancedTransaction = await req(base, '/api/v1/finance/transactions', { method:'POST', headers: authz, body: JSON.stringify({
      transactionKey:`finance-unbalanced-${financeSuffix}`, description:'Unbalanced', currency:'USD',
      entries:[
        { accountId:financeArBody.id, side:'debit', amount:'1.0000', currency:'USD' },
        { accountId:financeRevenueBody.id, side:'credit', amount:'2.0000', currency:'USD' },
      ],
    }) });
    assert.equal(unbalancedTransaction.status, 201);
    const unbalancedTransactionBody = unbalancedTransaction.body as { id: string };
    const unbalancedPost = await req(base, `/api/v1/finance/transactions/${unbalancedTransactionBody.id}/post`, { method:'POST', headers: authz });
    assert.equal(unbalancedPost.status, 400);
    const financePosted = await req(base, `/api/v1/finance/transactions/${financeTransactionBody.id}/post`, { method:'POST', headers: authz });
    assert.equal(financePosted.status, 201);
    const financePostedBody = financePosted.body as { status: string; debit: string; credit: string };
    assert.equal(financePostedBody.status, 'posted');
    assert.equal(financePostedBody.debit, '12.3456');
    assert.equal(financePostedBody.credit, '12.3456');
    const financePostedAgain = await req(base, `/api/v1/finance/transactions/${financeTransactionBody.id}/post`, { method:'POST', headers: authz });
    assert.equal((financePostedAgain.body as { idempotent: boolean }).idempotent, true);
    await assert.rejects(withWorkspaceContext(ds, { workspaceId }, (m) => m.query('DELETE FROM finance_entries WHERE id=$1', [financeRevenueEntry.id])), /immutable/);

    for (const status of ['approved','payable','paid','cash_received']) {
      const recognition = await req(base, `/api/v1/finance/entries/${financeRevenueEntry.id}/recognition`, { method:'POST', headers: authz, body: JSON.stringify({ toStatus:status, eventKey:`finance-event-${financeSuffix}-${status}` }) });
      assert.equal(recognition.status, 201);
    }
    const backwardsRecognition = await req(base, `/api/v1/finance/entries/${financeRevenueEntry.id}/recognition`, { method:'POST', headers: authz, body: JSON.stringify({ toStatus:'approved' }) });
    assert.equal(backwardsRecognition.status, 400);

    const financeExpenseTransaction = await req(base, '/api/v1/finance/transactions', { method:'POST', headers: authz, body: JSON.stringify({
      transactionKey:`finance-expense-${financeSuffix}`, description:'Integration direct cost', currency:'USD',
      entries:[
        { accountId:financeExpenseBody.id, side:'debit', amount:'2.0000', currency:'USD', recognitionStatus:'confirmed', assetId:monAssetBody.id },
        { accountId:financeArBody.id, side:'credit', amount:'2.0000', currency:'USD', recognitionStatus:'confirmed', assetId:monAssetBody.id },
      ],
    }) });
    assert.equal(financeExpenseTransaction.status, 201);
    const financeExpenseTransactionBody = financeExpenseTransaction.body as { id: string };
    assert.equal((await req(base, `/api/v1/finance/transactions/${financeExpenseTransactionBody.id}/post`, { method:'POST', headers: authz })).status, 201);

    const costAllocation = await req(base, '/api/v1/finance/cost-allocations', { method:'POST', headers: authz, body: JSON.stringify({
      key:`finance-cost-${financeSuffix}`, periodStart:new Date(Date.now() - 60000).toISOString(), periodEnd:new Date(Date.now() + 60000).toISOString(),
      amount:'3.0000', currency:'USD', allocationBasis:'even', assetId:monAssetBody.id,
    }) });
    assert.equal(costAllocation.status, 201);
    const costAllocationBody = costAllocation.body as { id: string; version: number };
    assert.equal(costAllocationBody.version, 1);
    const costAllocationApproved = await req(base, `/api/v1/finance/cost-allocations/${costAllocationBody.id}/approve`, { method:'POST', headers: authz });
    assert.equal(costAllocationApproved.status, 201);
    assert.equal((costAllocationApproved.body as { status: string }).status, 'approved');
    await assert.rejects(withWorkspaceContext(ds, { workspaceId }, (m) => m.query(`UPDATE finance_cost_allocations SET amount='4.0000' WHERE id=$1`, [costAllocationBody.id])), /immutable/);

    const profitability = await req(base, `/api/v1/finance/profitability?assetId=${monAssetBody.id}&currency=USD&windowStart=${encodeURIComponent(new Date(Date.now() - 60000).toISOString())}&windowEnd=${encodeURIComponent(new Date(Date.now() + 60000).toISOString())}`, { headers: authz });
    assert.equal(profitability.status, 200);
    const profitabilityBody = profitability.body as { revenue: { gross: string; cashReceived: string }; directCosts: string; allocatedCosts: string; grossProfit: string; netProfit: string; cashflow: string; receivables: string };
    assert.equal(profitabilityBody.revenue.gross, '24.8456');
    assert.equal(profitabilityBody.revenue.cashReceived, '12.3456');
    assert.equal(profitabilityBody.directCosts, '2.0000');
    assert.equal(profitabilityBody.allocatedCosts, '3.0000');
    assert.equal(profitabilityBody.grossProfit, '22.8456');
    assert.equal(profitabilityBody.netProfit, '19.8456');
    assert.equal(profitabilityBody.cashflow, '12.3456');
    assert.equal(profitabilityBody.receivables, '0');

    const crossFinanceAccounts = await req(base, '/api/v1/finance/accounts', { headers: authz2 });
    assert.equal(crossFinanceAccounts.status, 200);
    assert.equal((crossFinanceAccounts.body as Array<{ id: string }>).some((account) => account.id === financeArBody.id), false);
    const crossFinanceTransaction = await req(base, '/api/v1/finance/transactions', { method:'POST', headers: authz2, body: JSON.stringify({
      transactionKey:`finance-cross-${financeSuffix}`, description:'Cross workspace', currency:'USD',
      entries:[
        { accountId:financeArBody.id, side:'debit', amount:'1.0000', currency:'USD' },
        { accountId:financeRevenueBody.id, side:'credit', amount:'1.0000', currency:'USD' },
      ],
    }) });
    assert.equal(crossFinanceTransaction.status, 404);
    assert.equal((await req(base, '/api/v1/finance/accounts', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/finance/accounts', { method:'POST', headers: analystAuthz, body: JSON.stringify({ code:`nope-${financeSuffix}`, name:'Nope', type:'asset' }) })).status, 403);

    const analyticsSuffix = Date.now() + 1;
    const analyticsMetricV1 = await req(base, '/api/v1/analytics/metric-definitions', { method:'POST', headers: authz, body: JSON.stringify({ key:`sessions-${analyticsSuffix}`, version:1, name:'Sessions', unit:'count', valueType:'number', aggregation:'sum', dimensions:['device'] }) });
    assert.equal(analyticsMetricV1.status, 201);
    const analyticsMetricV1Body = analyticsMetricV1.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/metric-definitions/${analyticsMetricV1Body.id}/activate`, { method:'POST', headers: authz })).status, 201);
    const analyticsMetricV2 = await req(base, '/api/v1/analytics/metric-definitions', { method:'POST', headers: authz, body: JSON.stringify({ key:`sessions-${analyticsSuffix}`, version:2, name:'Sessions v2', status:'active' }) });
    assert.equal(analyticsMetricV2.status, 201);
    const analyticsMetricV2Body = analyticsMetricV2.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/metric-definitions/${analyticsMetricV2Body.id}/activate`, { method:'POST', headers: authz })).status, 201);
    const analyticsActiveMetrics = await req(base, '/api/v1/analytics/metric-definitions?status=active', { headers: authz });
    assert.equal(analyticsActiveMetrics.status, 200);
    const analyticsActiveMetricsBody = analyticsActiveMetrics.body as Array<{ id: string; status: string; key: string }>;
    const analyticsCurrentActiveMetrics = analyticsActiveMetricsBody.filter((metric) => metric.key === `sessions-${analyticsSuffix}`);
    assert.equal(analyticsCurrentActiveMetrics.length, 1);
    assert.equal(analyticsCurrentActiveMetrics[0].id, analyticsMetricV2Body.id);
    const analyticsMetricConflict = await req(base, '/api/v1/analytics/metric-definitions', { method:'POST', headers: authz, body: JSON.stringify({ key:`sessions-${analyticsSuffix}`, version:1, name:'Duplicate' }) });
    assert.equal(analyticsMetricConflict.status, 409);

    const analyticsSource = await req(base, '/api/v1/analytics/sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`site-${analyticsSuffix}`, name:'Integration Site', kind:'web' }) });
    assert.equal(analyticsSource.status, 201);
    const analyticsSourceBody = analyticsSource.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/sources/${analyticsSourceBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active' }) })).status, 201);
    const analyticsConnection = await req(base, '/api/v1/analytics/connections', { method:'POST', headers: authz, body: JSON.stringify({ sourceId:analyticsSourceBody.id, key:`connection-${analyticsSuffix}` }) });
    assert.equal(analyticsConnection.status, 201);
    const analyticsConnectionBody = analyticsConnection.body as { id: string };
    const analyticsStream = await req(base, '/api/v1/analytics/streams', { method:'POST', headers: authz, body: JSON.stringify({ sourceId:analyticsSourceBody.id, key:`views-${analyticsSuffix}`, name:'Page Views', eventType:'page.view' }) });
    assert.equal(analyticsStream.status, 201);
    const analyticsStreamBody = analyticsStream.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/streams/${analyticsStreamBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active' }) })).status, 201);
    const analyticsSchema = await req(base, '/api/v1/analytics/schemas', { method:'POST', headers: authz, body: JSON.stringify({ streamId:analyticsStreamBody.id, version:1, jsonSchema:{ type:'object', required:['path'] } }) });
    assert.equal(analyticsSchema.status, 201);
    const analyticsSchemaBody = analyticsSchema.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/schemas/${analyticsSchemaBody.id}/activate`, { method:'POST', headers: authz })).status, 201);

    const analyticsNoConsent = await req(base, '/api/v1/analytics/events', { method:'POST', headers: authz, body: JSON.stringify({ eventId:`evt-no-consent-${analyticsSuffix}`, sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id, payload:{ path:'/no-consent' } }) });
    assert.equal(analyticsNoConsent.status, 400);
    const analyticsSensitive = await req(base, '/api/v1/analytics/events', { method:'POST', headers: authz, body: JSON.stringify({ eventId:`evt-sensitive-${analyticsSuffix}`, sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id, consentGranted:true, payload:{ email:'user@example.com' } }) });
    assert.equal(analyticsSensitive.status, 400);
    const analyticsEvent = await req(base, '/api/v1/analytics/events', { method:'POST', headers: authz, body: JSON.stringify({
      eventId:`evt-analytics-${analyticsSuffix}`, dedupeKey:`dedupe-analytics-${analyticsSuffix}`,
      sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id, schemaId:analyticsSchemaBody.id,
      assetId:monAssetBody.id, occurredAt:new Date().toISOString(), consentRequired:true, consentGranted:true,
      payload:{ path:'/analytics', value:42 },
    }) });
    assert.equal(analyticsEvent.status, 201);
    const analyticsEventBody = analyticsEvent.body as { id: string; status: string };
    assert.equal(analyticsEventBody.status, 'validated');
    const analyticsEventDuplicate = await req(base, '/api/v1/analytics/events', { method:'POST', headers: authz, body: JSON.stringify({ eventId:`evt-analytics-${analyticsSuffix}`, streamId:analyticsStreamBody.id, consentGranted:true, payload:{ path:'/analytics' } }) });
    assert.equal(analyticsEventDuplicate.status, 201);
    assert.equal((analyticsEventDuplicate.body as { id: string }).id, analyticsEventBody.id);
    const analyticsBatchedEvent = await req(base, '/api/v1/analytics/events', { method:'POST', headers: authz, body: JSON.stringify({
      eventId:`evt-batch-${analyticsSuffix}`, dedupeKey:`dedupe-batch-${analyticsSuffix}`,
      sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id, schemaId:analyticsSchemaBody.id,
      consentGranted:true, payload:{ path:'/batch', value:7 },
    }) });
    assert.equal(analyticsBatchedEvent.status, 201);

    const analyticsJob = await req(base, '/api/v1/analytics/ingestion-jobs', { method:'POST', headers: authz, body: JSON.stringify({ idempotencyKey:`analytics-job-${analyticsSuffix}`, sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id }) });
    assert.equal(analyticsJob.status, 201);
    const analyticsJobBody = analyticsJob.body as { id: string };
    const analyticsJobDuplicate = await req(base, '/api/v1/analytics/ingestion-jobs', { method:'POST', headers: authz, body: JSON.stringify({ idempotencyKey:`analytics-job-${analyticsSuffix}`, sourceId:analyticsSourceBody.id, streamId:analyticsStreamBody.id }) });
    assert.equal(analyticsJobDuplicate.status, 201);
    assert.equal((analyticsJobDuplicate.body as { id: string }).id, analyticsJobBody.id);

    const analyticsEventProcessed = await handleAnalyticsOutboxEvent({ eventType:'analytics.event_received', workspaceId, aggregateId:analyticsEventBody.id, payload:{ workspaceId, eventId:analyticsEventBody.id } });
    assert.equal(analyticsEventProcessed.outcome, 'processed');
    const analyticsEventProcessedAgain = await handleAnalyticsOutboxEvent({ eventType:'analytics.event_received', workspaceId, aggregateId:analyticsEventBody.id, payload:{ workspaceId, eventId:analyticsEventBody.id } });
    assert.equal(analyticsEventProcessedAgain.outcome, 'already_processed');
    const analyticsJobProcessed = await handleAnalyticsOutboxEvent({ eventType:'analytics.ingestion_requested', workspaceId, aggregateId:analyticsJobBody.id, payload:{ workspaceId, jobId:analyticsJobBody.id } });
    assert.equal(analyticsJobProcessed.outcome, 'processed');
    assert.equal(analyticsJobProcessed.status, 'succeeded');
    const analyticsJobProcessedAgain = await handleAnalyticsOutboxEvent({ eventType:'analytics.ingestion_requested', workspaceId, aggregateId:analyticsJobBody.id, payload:{ workspaceId, jobId:analyticsJobBody.id } });
    assert.equal(analyticsJobProcessedAgain.outcome, 'already_processed');

    const analyticsJobFetched = await req(base, `/api/v1/analytics/ingestion-jobs/${analyticsJobBody.id}`, { headers: authz });
    assert.equal(analyticsJobFetched.status, 200);
    const analyticsJobFetchedBody = analyticsJobFetched.body as { status: string; recordsReceived: number; recordsAccepted: number };
    assert.equal(analyticsJobFetchedBody.status, 'succeeded');
    assert.equal(analyticsJobFetchedBody.recordsReceived, 1);
    assert.equal(analyticsJobFetchedBody.recordsAccepted, 1);
    const analyticsEventsList = await req(base, `/api/v1/analytics/events?streamId=${analyticsStreamBody.id}`, { headers: authz });
    assert.equal(analyticsEventsList.status, 200);
    const analyticsEventsListBody = analyticsEventsList.body as Array<{ id: string; status: string; normalizedPayload: Record<string, unknown> }>;
    assert.equal(analyticsEventsListBody.length, 2);
    assert.ok(analyticsEventsListBody.every((event) => event.status === 'processed'));
    assert.equal(analyticsEventsListBody.find((event) => event.id === analyticsEventBody.id)?.normalizedPayload.eventId, `evt-analytics-${analyticsSuffix}`);
    const analyticsOutboxRows = await ds.query(`SELECT event_type FROM outbox_events WHERE workspace_id=$1 AND event_type LIKE 'analytics.%'`, [workspaceId]) as Array<{ event_type: string }>;
    const analyticsOutboxTypes = analyticsOutboxRows.map((row) => row.event_type);
    assert.equal(analyticsOutboxTypes.includes('analytics.metric_definition_activated'), true);
    assert.equal(analyticsOutboxTypes.includes('analytics.ingestion_requested'), true);
    assert.equal(analyticsOutboxTypes.includes('analytics.ingestion_completed'), true);
    assert.equal(analyticsOutboxTypes.includes('analytics.event_processed'), true);

    assert.equal((await req(base, '/api/v1/analytics/sources', { headers: authz2 })).status, 200);
    assert.equal(((await req(base, '/api/v1/analytics/sources', { headers: authz2 })).body as unknown[]).length, 0);
    assert.equal((await req(base, '/api/v1/analytics/connections', { method:'POST', headers: authz2, body: JSON.stringify({ sourceId:analyticsSourceBody.id, key:`cross-${analyticsSuffix}` }) })).status, 404);
    assert.equal((await req(base, '/api/v1/analytics/sources', { headers: analystAuthz })).status, 200);
    assert.equal((await req(base, '/api/v1/analytics/sources', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`nope-${analyticsSuffix}`, name:'Nope', kind:'web' }) })).status, 403);

    const collectorSuffix = Date.now() + 2;
    const collectorSource = await req(base, '/api/v1/analytics/sources', { method:'POST', headers: authz, body: JSON.stringify({ key:`collector-${collectorSuffix}`, name:'Collector Source', kind:'sdk', config:{ rateLimitPerMinute:3 } }) });
    assert.equal(collectorSource.status, 201);
    const collectorSourceBody = collectorSource.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/sources/${collectorSourceBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active' }) })).status, 201);
    const collectorStream = await req(base, '/api/v1/analytics/streams', { method:'POST', headers: authz, body: JSON.stringify({
      sourceId:collectorSourceBody.id, key:`collector-stream-${collectorSuffix}`, name:'Collector Views', eventType:'page.view',
      config:{ metricKey:'collector_views', dimensionKey:'path', consentCategory:'analytics' },
    }) });
    assert.equal(collectorStream.status, 201);
    const collectorStreamBody = collectorStream.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/streams/${collectorStreamBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'active' }) })).status, 201);
    const collectorSchema = await req(base, '/api/v1/analytics/schemas', { method:'POST', headers: authz, body: JSON.stringify({ streamId:collectorStreamBody.id, version:1, jsonSchema:{ type:'object' } }) });
    assert.equal(collectorSchema.status, 201);
    const collectorSchemaBody = collectorSchema.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/schemas/${collectorSchemaBody.id}/activate`, { method:'POST', headers: authz })).status, 201);

    const collectorBatch = await req(base, '/api/v1/analytics/collector', { method:'POST', headers: authz, body: JSON.stringify({ events:[
      { eventId:`col-a-${collectorSuffix}`, sourceKey:`collector-${collectorSuffix}`, streamKey:`collector-stream-${collectorSuffix}`, schemaVersion:1, consent:{ analytics:true }, payload:{ path:'/collector', value:'1.5', email:'user@example.com' } },
      { eventId:`col-no-consent-${collectorSuffix}`, sourceKey:`collector-${collectorSuffix}`, streamKey:`collector-stream-${collectorSuffix}`, schemaVersion:1, consent:{ advertising:true }, payload:{ path:'/ads' } },
      { eventId:`col-b-${collectorSuffix}`, sourceKey:`collector-${collectorSuffix}`, streamKey:`collector-stream-${collectorSuffix}`, schemaVersion:1, consent:{ analytics:true }, payload:{ path:'/collector', value:'2.5', password:'secret' } },
    ] }) });
    assert.equal(collectorBatch.status, 201);
    const collectorBatchBody = collectorBatch.body as { accepted: number; ignored: number; deduped: number };
    assert.equal(collectorBatchBody.accepted, 2);
    assert.equal(collectorBatchBody.ignored, 1);
    assert.equal(collectorBatchBody.deduped, 0);
    const collectorDuplicate = await req(base, '/api/v1/analytics/collector', { method:'POST', headers: authz, body: JSON.stringify({ events:[
      { eventId:`col-a-${collectorSuffix}`, sourceKey:`collector-${collectorSuffix}`, streamKey:`collector-stream-${collectorSuffix}`, schemaVersion:1, consent:{ analytics:true }, payload:{ path:'/collector', value:'9.9' } },
    ] }) });
    assert.equal(collectorDuplicate.status, 201);
    assert.equal((collectorDuplicate.body as { deduped: number }).deduped, 1);
    const collectorRateLimited = await req(base, '/api/v1/analytics/collector', { method:'POST', headers: authz, body: JSON.stringify({ events:[
      { eventId:`col-rate-${collectorSuffix}`, sourceKey:`collector-${collectorSuffix}`, streamKey:`collector-stream-${collectorSuffix}`, schemaVersion:1, consent:{ analytics:true }, payload:{ path:'/rate-limited' } },
    ] }) });
    assert.equal(collectorRateLimited.status, 429);

    const collectorJob = await req(base, '/api/v1/analytics/ingestion-jobs', { method:'POST', headers: authz, body: JSON.stringify({ idempotencyKey:`collector-job-${collectorSuffix}`, sourceId:collectorSourceBody.id, streamId:collectorStreamBody.id }) });
    assert.equal(collectorJob.status, 201);
    const collectorJobBody = collectorJob.body as { id: string };
    const collectorJobProcessed = await handleAnalyticsOutboxEvent({ eventType:'analytics.ingestion_requested', workspaceId, aggregateId:collectorJobBody.id, payload:{ workspaceId, jobId:collectorJobBody.id } });
    assert.equal(collectorJobProcessed.status, 'succeeded');

    const collectorEventsList = await req(base, `/api/v1/analytics/events?streamId=${collectorStreamBody.id}`, { headers: authz });
    assert.equal(collectorEventsList.status, 200);
    const collectorEventsListBody = collectorEventsList.body as Array<{ eventId: string; payload: Record<string, unknown> }>;
    assert.equal(collectorEventsListBody.length, 2);
    const collectorEventRow = collectorEventsListBody.find((event) => event.eventId === `col-a-${collectorSuffix}`);
    assert.ok(collectorEventRow);
    assert.equal(collectorEventRow.payload.path, '/collector');
    assert.equal(collectorEventRow.payload.email, undefined);
    assert.equal(collectorEventRow.payload.password, undefined);

    const aggregates = await req(base, `/api/v1/analytics/aggregates?streamId=${collectorStreamBody.id}&metricKey=collector_views`, { headers: authz });
    assert.equal(aggregates.status, 200);
    const aggregatesBody = aggregates.body as Array<{ metricKey: string; dimensionKey: string; value: string; eventsCount: number }>;
    assert.equal(aggregatesBody.length, 1);
    assert.equal(aggregatesBody[0].metricKey, 'collector_views');
    assert.equal(aggregatesBody[0].dimensionKey, '/collector');
    assert.equal(aggregatesBody[0].value, '4.000000');
    assert.equal(aggregatesBody[0].eventsCount, 2);
    assert.equal((await req(base, '/api/v1/analytics/collector', { method:'POST', headers: authz2, body: JSON.stringify({ events:[] }) })).status, 400);
    assert.equal((await req(base, '/api/v1/analytics/collector', { method:'POST', headers: analystAuthz, body: JSON.stringify({ events:[] }) })).status, 403);

    const reportWindowStart = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const reportWindowEnd = new Date(Date.now() + 60 * 1000).toISOString();
    const feeds = await req(base, '/api/v1/analytics/feeds', { headers: authz });
    assert.equal(feeds.status, 200);
    assert.equal((feeds.body as unknown[]).length, 7);
    const assetDashboard = await req(base, `/api/v1/analytics/dashboards/asset?assetId=${monAssetBody.id}&feed=audience&windowStart=${encodeURIComponent(reportWindowStart)}&windowEnd=${encodeURIComponent(reportWindowEnd)}`, { headers: authz });
    assert.equal(assetDashboard.status, 200);
    const assetDashboardBody = assetDashboard.body as { requestKey: string; scope: string; feeds: { audience: { events: number; streams: number } } };
    assert.equal(assetDashboardBody.scope, 'asset');
    assert.ok(assetDashboardBody.feeds.audience.events >= 1);
    const snapshot = await req(base, `/api/v1/analytics/report-snapshots/${assetDashboardBody.requestKey}`, { headers: authz });
    assert.equal(snapshot.status, 200);
    assert.equal((snapshot.body as { requestKey: string }).requestKey, assetDashboardBody.requestKey);
    const portfolioDashboard = await req(base, `/api/v1/analytics/dashboards/portfolio?portfolioId=${portfolioBody.id}&feed=revenue&windowStart=${encodeURIComponent(reportWindowStart)}&windowEnd=${encodeURIComponent(reportWindowEnd)}`, { headers: authz });
    assert.equal(portfolioDashboard.status, 200);
    const portfolioDashboardBody = portfolioDashboard.body as { scope: string; feeds: { revenue: unknown[] } };
    assert.equal(portfolioDashboardBody.scope, 'portfolio');
    assert.ok(Array.isArray(portfolioDashboardBody.feeds.revenue));
    assert.equal((await req(base, `/api/v1/analytics/dashboards/asset?windowStart=${encodeURIComponent(reportWindowStart)}&windowEnd=${encodeURIComponent(reportWindowEnd)}`, { headers: authz })).status, 400);
    const externalReportRun = await req(base, '/api/v1/analytics/external-report-runs', { method:'POST', headers: authz, body: JSON.stringify({
      connectionId:analyticsConnectionBody.id, providerKey:'mock-search', feedKind:'search',
      windowStart:reportWindowStart, windowEnd:reportWindowEnd,
    }) });
    assert.equal(externalReportRun.status, 201);
    const externalReportRunBody = externalReportRun.body as { id: string; deduped: boolean };
    assert.equal(externalReportRunBody.deduped, false);
    const externalReportRunDuplicate = await req(base, '/api/v1/analytics/external-report-runs', { method:'POST', headers: authz, body: JSON.stringify({
      connectionId:analyticsConnectionBody.id, providerKey:'mock-search', feedKind:'search',
      windowStart:reportWindowStart, windowEnd:reportWindowEnd,
    }) });
    assert.equal(externalReportRunDuplicate.status, 201);
    assert.equal((externalReportRunDuplicate.body as { deduped: boolean }).deduped, true);
    const externalReportProcessed = await handleAnalyticsOutboxEvent({ eventType:'analytics.external_report_requested', workspaceId, aggregateId:externalReportRunBody.id, payload:{ workspaceId, runId:externalReportRunBody.id } });
    assert.equal(externalReportProcessed.status, 'adapter_pending');
    const externalReportProcessedAgain = await handleAnalyticsOutboxEvent({ eventType:'analytics.external_report_requested', workspaceId, aggregateId:externalReportRunBody.id, payload:{ workspaceId, runId:externalReportRunBody.id } });
    assert.equal(externalReportProcessedAgain.outcome, 'already_processed');
    const externalReportRuns = await req(base, '/api/v1/analytics/external-report-runs?feedKind=search', { headers: authz });
    assert.equal(externalReportRuns.status, 200);
    assert.equal(((externalReportRuns.body as Array<{ id: string }>).some((run) => run.id === externalReportRunBody.id)), true);
    assert.equal((await req(base, '/api/v1/analytics/external-report-runs', { method:'POST', headers: analystAuthz, body: JSON.stringify({
      connectionId:analyticsConnectionBody.id, providerKey:'unauthorized', feedKind:'search',
      windowStart:reportWindowStart, windowEnd:reportWindowEnd,
    }) })).status, 403);

    const scoreRefresh = await req(base, `/api/v1/analytics/asset-performance/${monAssetBody.id}/score`, { method:'POST', headers: authz, body: JSON.stringify({ windowStart:reportWindowStart, windowEnd:reportWindowEnd }) });
    assert.equal(scoreRefresh.status, 201);
    const scoreBody = scoreRefresh.body as { id: string; version: number; score: string; lifecycle: string; evidence: Record<string, unknown> };
    assert.ok(scoreBody.version >= 1);
    assert.ok(scoreBody.evidence.thresholds);
    const scoreList = await req(base, `/api/v1/analytics/asset-performance/${monAssetBody.id}/scores`, { headers: authz });
    assert.equal(scoreList.status, 200);
    assert.ok((scoreList.body as unknown[]).length >= 1);
    const latestScore = await req(base, `/api/v1/analytics/asset-performance/${monAssetBody.id}`, { headers: authz });
    assert.equal(latestScore.status, 200);
    assert.equal((latestScore.body as { id: string }).id, scoreBody.id);

    const detectedInsights = await req(base, '/api/v1/analytics/insights/detect', { method:'POST', headers: authz, body: JSON.stringify({ assetId:monAssetBody.id, windowStart:reportWindowStart, windowEnd:reportWindowEnd }) });
    assert.equal(detectedInsights.status, 201);
    const detectedInsightsBody = detectedInsights.body as { insights: Array<{ id: string; kind: string }> };
    assert.ok(detectedInsightsBody.insights.length >= 1);
    const insightBody = detectedInsightsBody.insights[0];
    const insightList = await req(base, `/api/v1/analytics/insights?assetId=${monAssetBody.id}`, { headers: authz });
    assert.equal(insightList.status, 200);
    assert.ok((insightList.body as unknown[]).length >= 1);
    assert.equal((await req(base, `/api/v1/analytics/insights/${insightBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'investigating' }) })).status, 201);
    const investigation = await req(base, `/api/v1/analytics/insights/${insightBody.id}/investigations`, { method:'POST', headers: authz, body: JSON.stringify({ notes:['checking source spikes'] }) });
    assert.equal(investigation.status, 201);
    const investigationBody = investigation.body as { id: string };
    assert.equal((await req(base, `/api/v1/analytics/investigations/${investigationBody.id}`, { method:'POST', headers: authz, body: JSON.stringify({ status:'concluded', note:'verified', outcome:'no action' }) })).status, 201);

    const forecasts = await req(base, '/api/v1/analytics/forecasts/generate', { method:'POST', headers: authz, body: JSON.stringify({ assetId:monAssetBody.id, metricKey:'forecast-test', horizonDays:7, windowStart:reportWindowStart, windowEnd:reportWindowEnd }) });
    assert.equal(forecasts.status, 201);
    const forecastsBody = forecasts.body as { rows: Array<{ id: string; scenario: string; value: string; assumptions: Record<string, unknown> }>; deduped: boolean };
    assert.equal(forecastsBody.rows.length, 3);
    const baseForecast = forecastsBody.rows.find((row) => row.scenario === 'base');
    assert.ok(baseForecast);
    assert.equal(baseForecast.assumptions.baseline, '0');
    assert.equal((await req(base, '/api/v1/analytics/forecasts/generate', { method:'POST', headers: authz, body: JSON.stringify({ assetId:monAssetBody.id, metricKey:'forecast-test', horizonDays:7, windowStart:reportWindowStart, windowEnd:reportWindowEnd }) })).status, 201);
    const forecastList = await req(base, '/api/v1/analytics/forecasts?metricKey=forecast-test', { headers: authz });
    assert.equal(forecastList.status, 200);
    assert.ok((forecastList.body as unknown[]).length >= 3);
    const forecastOutcome = await req(base, `/api/v1/analytics/forecasts/${baseForecast.id}/outcome`, { method:'POST', headers: authz, body: JSON.stringify({ actualValue:'15.000000', note:'recorded outcome' }) });
    assert.equal(forecastOutcome.status, 201);
    assert.equal((forecastOutcome.body as { status: string }).status, 'outcome_recorded');
    for (const eventType of [
      'analytics.asset_score_refreshed',
      'analytics.insight_detected',
      'analytics.insight_status_changed',
      'analytics.investigation_created',
      'analytics.investigation_updated',
      'analytics.forecast_generated',
      'analytics.forecast_outcome_recorded',
    ]) {
      const result = await handleAnalyticsOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }
    assert.equal((await req(base, `/api/v1/analytics/asset-performance/${monAssetBody.id}/score`, { method:'POST', headers: analystAuthz, body: JSON.stringify({}) })).status, 403);
    assert.equal((await req(base, '/api/v1/analytics/forecasts/generate', { method:'POST', headers: analystAuthz, body: JSON.stringify({ metricKey:'forbidden', horizonDays:1 }) })).status, 403);

    const experimentSuffix = randomUUID().slice(0, 8);
    const experiment = await req(base, '/api/v1/analytics/experiments', { method:'POST', headers: authz, body: JSON.stringify({
      key:`exp-integration-${experimentSuffix}`, name:'Integration experiment', hypothesis:'A second variant improves conversion',
      primaryMetric:'conversion', guardrails:['guardrail_events'], sampleSize:100, trafficSplit:0.5,
      variants:[
        { key:'control', name:'Control', isControl:true, allocation:0.5 },
        { key:'variant-a', name:'Variant A', isControl:false, allocation:0.5 },
      ],
    }) });
    assert.equal(experiment.status, 201);
    const experimentBody = experiment.body as { id: string; key: string; status: string };
    assert.equal(experimentBody.status, 'draft');
    const experimentList = await req(base, '/api/v1/analytics/experiments?status=draft', { headers: authz });
    assert.equal(experimentList.status, 200);
    assert.ok((experimentList.body as Array<{ id: string }>).some((row) => row.id === experimentBody.id));
    const experimentStarted = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'running' }) });
    assert.equal(experimentStarted.status, 201);
    assert.equal((experimentStarted.body as { status: string }).status, 'running');
    const experimentDetail = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}`, { headers: authz });
    assert.equal(experimentDetail.status, 200);
    const experimentDetailBody = experimentDetail.body as { variants: Array<{ id: string; key: string; isControl: boolean }> };
    assert.equal(experimentDetailBody.variants.length, 2);
    const controlVariant = experimentDetailBody.variants.find((variant) => variant.isControl);
    const treatmentVariant = experimentDetailBody.variants.find((variant) => variant.key === 'variant-a');
    assert.ok(controlVariant);
    assert.ok(treatmentVariant);
    const exposure = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/events`, { method:'POST', headers: authz, body: JSON.stringify({ variantId:controlVariant.id, subjectKey:`subject-${experimentSuffix}`, eventType:'exposure' }) });
    assert.equal(exposure.status, 201);
    assert.equal((exposure.body as { deduped: boolean }).deduped, false);
    const duplicateExposure = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/events`, { method:'POST', headers: authz, body: JSON.stringify({ variantId:controlVariant.id, subjectKey:`subject-${experimentSuffix}`, eventType:'exposure' }) });
    assert.equal(duplicateExposure.status, 201);
    assert.equal((duplicateExposure.body as { deduped: boolean }).deduped, true);
    const conversion = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/events`, { method:'POST', headers: authz, body: JSON.stringify({ variantId:treatmentVariant.id, subjectKey:`subject-${experimentSuffix}`, eventType:'conversion', metricValue:'3.5000' }) });
    assert.equal(conversion.status, 201);
    const experimentResults = await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/results`, { headers: authz });
    assert.equal(experimentResults.status, 200);
    const experimentResultsBody = experimentResults.body as { variants: Array<{ key: string; exposures: number; conversions: number; conversion_rate: string; average_value: string }> };
    assert.equal(experimentResultsBody.variants.length, 2);
    assert.equal(experimentResultsBody.variants.find((variant) => variant.key === 'control')?.exposures, 1);
    assert.equal(experimentResultsBody.variants.find((variant) => variant.key === 'variant-a')?.conversions, 1);
    assert.equal((await req(base, `/api/v1/analytics/experiments/${experimentBody.id}/status`, { method:'POST', headers: authz, body: JSON.stringify({ status:'completed' }) })).status, 201);
    assert.equal((await req(base, '/api/v1/analytics/experiments', { method:'POST', headers: analystAuthz, body: JSON.stringify({ key:`exp-forbidden-${experimentSuffix}`, name:'Forbidden', hypothesis:'x', primaryMetric:'x', variants:[{ key:'a', name:'A', isControl:true, allocation:0.5 }] }) })).status, 403);

    const recommendation = await req(base, '/api/v1/analytics/recommendations', { method:'POST', headers: authz, body: JSON.stringify({
      key:`rec-integration-${experimentSuffix}`, assetId:monAssetBody.id, insightId:insightBody.id, actionType:'content_update',
      title:'Refresh integration campaign', rationale:'Experiment and insight evidence', evidence:{ experimentId:experimentBody.id },
      projectedImpact:{ metric:'conversion' }, confidence:'0.9000',
    }) });
    assert.equal(recommendation.status, 201);
    const recommendationBody = recommendation.body as { id: string; status: string; deduped: boolean };
    assert.equal(recommendationBody.status, 'proposed');
    assert.equal(recommendationBody.deduped, false);
    const duplicateRecommendation = await req(base, '/api/v1/analytics/recommendations', { method:'POST', headers: authz, body: JSON.stringify({
      key:`rec-integration-${experimentSuffix}`, actionType:'content_update', title:'Refresh integration campaign',
      rationale:'Duplicate', confidence:'0.9000',
    }) });
    assert.equal((duplicateRecommendation.body as { deduped: boolean }).deduped, true);
    const recommendationFromInsight = await req(base, `/api/v1/analytics/recommendations/from-insight/${insightBody.id}`, { method:'POST', headers: authz, body: JSON.stringify({}) });
    assert.equal(recommendationFromInsight.status, 201);
    const recommendationList = await req(base, `/api/v1/analytics/recommendations?assetId=${monAssetBody.id}&status=proposed`, { headers: authz });
    assert.equal(recommendationList.status, 200);
    assert.ok((recommendationList.body as Array<{ id: string }>).some((row) => row.id === recommendationBody.id));
    const recommendationApproved = await req(base, `/api/v1/analytics/recommendations/${recommendationBody.id}/decide`, { method:'POST', headers: authz, body: JSON.stringify({ decision:'approve', note:'approved by integration spec' }) });
    assert.equal(recommendationApproved.status, 201);
    assert.equal((recommendationApproved.body as { status: string }).status, 'approved');
    const recommendationExecuted = await req(base, `/api/v1/analytics/recommendations/${recommendationBody.id}/execute`, { method:'POST', headers: authz, body: JSON.stringify({ idempotencyKey:`exec-integration-${experimentSuffix}`, payload:{ assetId:monAssetBody.id } }) });
    assert.equal(recommendationExecuted.status, 201);
    assert.equal((recommendationExecuted.body as { status: string }).status, 'pending');
    const recommendationExecutedAgain = await req(base, `/api/v1/analytics/recommendations/${recommendationBody.id}/execute`, { method:'POST', headers: authz, body: JSON.stringify({ idempotencyKey:`exec-integration-${experimentSuffix}`, payload:{} }) });
    assert.equal((recommendationExecutedAgain.body as { deduped: boolean }).deduped, true);
    const executionBody = recommendationExecuted.body as { id: string };
    const recommendationExecProcessed = await handleAnalyticsOutboxEvent({ eventType:'analytics.recommendation_execution_requested', workspaceId, aggregateId:executionBody.id, payload:{ workspaceId, executionId:executionBody.id, recommendationId:recommendationBody.id } });
    assert.equal(recommendationExecProcessed.outcome, 'processed');
    assert.equal(recommendationExecProcessed.status, 'succeeded');
    const recommendationExecProcessedAgain = await handleAnalyticsOutboxEvent({ eventType:'analytics.recommendation_execution_requested', workspaceId, aggregateId:executionBody.id, payload:{ workspaceId, executionId:executionBody.id, recommendationId:recommendationBody.id } });
    assert.equal(recommendationExecProcessedAgain.outcome, 'already_processed');
    const recommendationOutcome = await req(base, `/api/v1/analytics/recommendations/${recommendationBody.id}/outcome`, { method:'POST', headers: authz, body: JSON.stringify({ outcome:{ status:'improved', delta:'1.2500' }, note:'recorded outcome' }) });
    assert.equal(recommendationOutcome.status, 201);
    assert.equal((recommendationOutcome.body as { outcome: Record<string, unknown> }).outcome.delta, '1.2500');
    for (const eventType of [
      'analytics.experiment_created',
      'analytics.experiment_status_changed',
      'analytics.experiment_event_recorded',
      'analytics.recommendation_proposed',
      'analytics.recommendation_decided',
      'analytics.recommendation_execution_completed',
      'analytics.recommendation_outcome_recorded',
    ]) {
      const result = await handleAnalyticsOutboxEvent({ eventType, workspaceId, aggregateId: randomUUID(), payload: {} });
      assert.equal(result.outcome, 'acknowledged');
    }
    assert.equal((await req(base, '/api/v1/analytics/recommendations', { method:'POST', headers: analystAuthz, body: JSON.stringify({ actionType:'custom', title:'Forbidden', rationale:'x', confidence:'0.5' }) })).status, 403);

    // P5.1 provider registry, versioned scoring configs, deterministic scoring, activation guard
    const pfx = `p51-${randomUUID().slice(0, 8)}`;
    assert.equal((await req(base, '/api/v1/monetization/providers', { headers: authz })).status, 200);
    assert.equal((await req(base, '/api/v1/monetization/providers', {
      method: 'POST', headers: analystAuthz, body: JSON.stringify({ providerKey: `${pfx}-bad`, name: 'Bad', capabilities: ['unknown'] }),
    })).status, 403);
    assert.equal((await req(base, '/api/v1/monetization/providers', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: `${pfx}-bad`, name: 'Bad', capabilities: ['unknown'] }),
    })).status, 400);
    const providerCreate = await req(base, '/api/v1/monetization/providers', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: pfx, name: 'Registry Provider', capabilities: ['ads', 'affiliate'] }),
    });
    assert.equal(providerCreate.status, 201);
    const providerId = (providerCreate.body as { id: string }).id;
    assert.equal((await req(base, '/api/v1/monetization/providers', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: pfx, name: 'Dup', capabilities: ['ads'] }),
    })).status, 409);
    const providersList = await req(base, '/api/v1/monetization/providers', { headers: authz });
    assert.ok((providersList.body as Array<{ id: string }>).some((p) => p.id === providerId));
    assert.equal(((await req(base, '/api/v1/monetization/providers', { headers: authz2 })).body as unknown[]).length, 0);

    assert.equal((await req(base, '/api/v1/monetization/scoring-configs', {
      method: 'POST', headers: authz, body: JSON.stringify({ version: 'v2-bad', weights: { bad: -1 } }),
    })).status, 400);
    const weights = { audienceFit: 0.4, revenuePotential: 0.35, brandSafety: 0.25 };
    const cfgV2 = await req(base, '/api/v1/monetization/scoring-configs', {
      method: 'POST', headers: authz, body: JSON.stringify({ version: 'v2', weights, thresholds: { approve: 75, recommend: 55 }, isActive: true }),
    });
    assert.equal(cfgV2.status, 201);
    assert.equal((cfgV2.body as { isActive: boolean }).isActive, true);
    assert.equal((await req(base, '/api/v1/monetization/scoring-configs', {
      method: 'POST', headers: authz, body: JSON.stringify({ version: 'v2', weights }),
    })).status, 409);
    const cfgV3 = await req(base, '/api/v1/monetization/scoring-configs', {
      method: 'POST', headers: authz, body: JSON.stringify({ version: 'v3', weights, thresholds: { approve: 75, recommend: 55 }, isActive: true }),
    });
    assert.equal(cfgV3.status, 201);
    const cfgV3Id = (cfgV3.body as { id: string }).id;
    const cfgs = (await req(base, '/api/v1/monetization/scoring-configs', { headers: authz })).body as Array<{ id: string; isActive: boolean }>;
    assert.equal(cfgs.find((c) => c.id === (cfgV2.body as { id: string }).id)?.isActive, false);
    assert.equal(cfgs.find((c) => c.id === cfgV3Id)?.isActive, true);
    assert.equal((await req(base, `/api/v1/monetization/scoring-configs/${cfgV3Id}/activate`, { method: 'POST', headers: authz2 })).status, 404);
    assert.equal(((await req(base, '/api/v1/monetization/scoring-configs', { headers: authz2 })).body as unknown[]).length, 0);

    assert.equal((await req(base, '/api/v1/monetization/provider-accounts', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: pfx, name: 'Raw Secret', secretRef: 'sk-live-123' }),
    })).status, 400);
    const boundAccount = await req(base, '/api/v1/monetization/provider-accounts', {
      method: 'POST', headers: authz, body: JSON.stringify({ providerKey: pfx, name: 'Bound Account', secretRef: `env:${pfx.toUpperCase()}_KEY` }),
    });
    assert.equal(boundAccount.status, 201);
    assert.equal((boundAccount.body as { providerId: string }).providerId, providerId);

    const scored = await req(base, '/api/v1/monetization/assessments', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ assetId: monAssetBody.id, inputs: { audienceFit: 80, revenuePotential: 80, brandSafety: 80 } }),
    });
    assert.equal(scored.status, 201);
    const scoredBody = scored.body as { score: string; scoringVersion: string; scoringConfigId: string; recommendation: { decision: string; activation: string }; metadata: { recommendationOnly: boolean } };
    assert.equal(scoredBody.score, '80.0000');
    assert.equal(scoredBody.scoringVersion, 'v3');
    assert.equal(scoredBody.scoringConfigId, cfgV3Id);
    assert.equal(scoredBody.recommendation.decision, 'approve');
    assert.equal(scoredBody.recommendation.activation, 'manual_approval_required');
    assert.equal(scoredBody.metadata.recommendationOnly, true);

    const oldScored = await req(base, '/api/v1/monetization/assessments', {
      method: 'POST', headers: authz,
      body: JSON.stringify({ assetId: monAssetBody.id, scoringVersion: 'v2', inputs: { audienceFit: 90, revenuePotential: 90, brandSafety: 90 } }),
    });
    assert.equal(oldScored.status, 201);
    assert.equal((oldScored.body as { scoringVersion: string }).scoringVersion, 'v2');
    assert.equal((await req(base, `/api/v1/monetization/assessments/${(oldScored.body as { id: string }).id}/review`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'recommended' }),
    })).status, 201);
    assert.equal((await req(base, `/api/v1/monetization/assessments/${(oldScored.body as { id: string }).id}/review`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'approved' }),
    })).status, 201);
    const staleChannel = await req(base, '/api/v1/monetization/channels', {
      method: 'POST', headers: authz, body: JSON.stringify({ key: `stale-${pfx}`, name: 'Stale Scoring Channel', kind: 'ads' }),
    });
    assert.equal(staleChannel.status, 201);
    const staleActivation = await req(base, `/api/v1/monetization/channels/${(staleChannel.body as { id: string }).id}/status`, {
      method: 'POST', headers: authz, body: JSON.stringify({ status: 'active', approvedAssessmentId: (oldScored.body as { id: string }).id }),
    });
    assert.equal(staleActivation.status, 400);

    console.log('integration monetization-analytics spec: OK');
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
