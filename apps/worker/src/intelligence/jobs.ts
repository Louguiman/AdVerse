import { randomUUID } from 'node:crypto';
import { AppDataSource, DEFAULT_SCORING_CONFIG, DEFAULT_SCORING_CONFIG_KEY, EVIDENCE_STALE_PENALTY, canonicalScoringConfigHash, claimBusinessIdempotencyKey, computeEvidenceConfidence, computeOpportunityScore, withWorkspaceContext } from '@adverse/database';
import type { EntityManager } from 'typeorm';
import type { ProviderQuotaInput } from './providers/types';
import type { OpportunityScoringConfigShape } from '@adverse/database';
import { getProvider, validateSignalCollection } from './providers/provider';

type CollectInput = { workspaceId: string; sourceId?: string; provider: string; query?: string; marketCode?: string; locale?: string; limit?: number; idempotencyKey?: string; sourceConfig?: Record<string, unknown> };

const MAX_SIGNALS_PER_JOB = 25;

async function resolveProviderQuota(workspaceId: string, providerId: string): Promise<ProviderQuotaInput | undefined> {
  return withWorkspaceContext(AppDataSource, { workspaceId }, async (m) => {
    const rows: Array<Record<string, unknown>> = await m.query(`SELECT max_requests, max_cost FROM provider_quota_configs WHERE workspace_id=$1 AND provider_id=$2 AND is_active=true LIMIT 1`, [workspaceId, providerId]);
    const row = rows[0];
    if (!row) return undefined;
    return { providerId, maxRequests: Number(row.max_requests), maxCost: Number(row.max_cost) };
  });
}

export async function handleCollectSignals(input: CollectInput) {
  const provider = getProvider(input.provider);
  const limit = Math.min(Math.max(input.limit ?? 5, 1), MAX_SIGNALS_PER_JOB);
  const quota = await resolveProviderQuota(input.workspaceId, input.provider);
  const result = validateSignalCollection(await provider.collectSignals({ ...input, limit, quota }));
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    // source-aware config hook (for future real providers)
    const _cfg = input.sourceConfig ?? {};
    void _cfg;
    let created = 0;
    for (const s of result.signals) {
      const externalRef = s.externalId ?? (input.idempotencyKey ? `${input.idempotencyKey}:${s.title}` : null);
      if (externalRef) {
        const existing = await m.query(`SELECT id FROM signals WHERE workspace_id=$1 AND external_ref=$2 LIMIT 1`, [input.workspaceId, externalRef]);
        if (existing[0]) continue;
        const claimed = await claimBusinessIdempotencyKey(m, input.workspaceId, `signal:${externalRef}`);
        if (!claimed) continue;
      }
      const id = randomUUID();
      await m.query(
        `INSERT INTO signals (id, workspace_id, source_id, signal_type, title, external_ref, observed_at, payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [id, input.workspaceId, input.sourceId ?? null, s.signalType, s.title, externalRef, s.observedAt, JSON.stringify({ ...s.rawData, sourceUrl: s.sourceUrl ?? null, description: s.description ?? null, marketCode: s.marketCode ?? input.marketCode ?? null, locale: s.locale ?? input.locale ?? null, provider: provider.providerId })],
      );
      await m.query(
        `INSERT INTO outbox_events (workspace_id, event_type, aggregate_type, aggregate_id, payload) VALUES ($1,$2,'signal',$3,$4::jsonb)`,
        [input.workspaceId, 'signal.collected', id, JSON.stringify({ signalId: id, provider: provider.providerId, externalRef, idempotencyKey: input.idempotencyKey ?? null })],
      );
      created++;
    }
    return { provider: provider.providerId, seen: result.signals.length, created, limit, idempotencyKey: input.idempotencyKey ?? null };
  });
}

async function resolveWorkerScoringConfig(m: EntityManager, workspaceId: string, scoringVersion?: string): Promise<OpportunityScoringConfigShape> {
  let rows: Array<Record<string, unknown>>;
  if (scoringVersion) {
    rows = await m.query(`SELECT * FROM opportunity_scoring_configs WHERE workspace_id=$1 AND version=$2 ORDER BY (key = $3) DESC, is_active DESC LIMIT 1`, [workspaceId, scoringVersion, DEFAULT_SCORING_CONFIG_KEY]);
  } else {
    rows = await m.query(`SELECT * FROM opportunity_scoring_configs WHERE workspace_id=$1 AND key=$2 AND is_active=true LIMIT 1`, [workspaceId, DEFAULT_SCORING_CONFIG_KEY]);
  }
  if (scoringVersion && !rows[0]) {
    throw new Error(`Scoring config version not found for workspace: ${scoringVersion}`);
  }
  const row = rows[0];
  if (!row) {
    return {
      ...DEFAULT_SCORING_CONFIG,
      weights: { ...DEFAULT_SCORING_CONFIG.weights },
      riskThresholds: { ...DEFAULT_SCORING_CONFIG.riskThresholds },
    };
  }
  return {
    key: String(row.key),
    version: String(row.version),
    weights: row.weights as OpportunityScoringConfigShape['weights'],
    staleTotalPenaltyPoints: Number(row.stale_total_penalty_points),
    staleAfterDays: Number(row.stale_after_days),
    riskThresholds: { low: Number(row.risk_low_threshold), medium: Number(row.risk_medium_threshold) },
  };
}

export async function handleEvaluateOpportunity(input: { workspaceId: string; opportunityId: string; modelVersion?: string; scoringVersion?: string; idempotencyKey?: string }) {
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const opp = (await m.query(`SELECT id, status FROM opportunities WHERE id=$1 AND workspace_id=$2 LIMIT 1`, [input.opportunityId, input.workspaceId]))[0];
    if (!opp) throw new Error('Opportunity not found');
    if (input.idempotencyKey) {
      const existing = await m.query(`SELECT id, total_score, confidence_score, model_version, scoring_version FROM opportunity_scores WHERE workspace_id=$1 AND opportunity_id=$2 AND factors ->> 'idempotencyKey' = $3 ORDER BY created_at DESC LIMIT 1`, [input.workspaceId, input.opportunityId, input.idempotencyKey]);
      if (existing[0]) return { scoreId: existing[0].id, totalScore: Number(existing[0].total_score), confidenceScore: Number(existing[0].confidence_score), scoringVersion: existing[0].scoring_version, deduped: true };
    }
    const config = await resolveWorkerScoringConfig(m, input.workspaceId, input.scoringVersion);
    const [ev] = await m.query(`SELECT count(*)::int as n, count(*) FILTER (WHERE verification_status in ('verified','provider'))::int as verified, max(observed_at) as latest_observed FROM opportunity_evidence WHERE opportunity_id=$1 AND workspace_id=$2 AND (expires_at IS NULL OR expires_at > now()) AND observed_at <= now()`, [input.opportunityId, input.workspaceId]);
    const [co] = await m.query(`SELECT count(*)::int as n FROM competitor_observations WHERE opportunity_id=$1 AND workspace_id=$2`, [input.opportunityId, input.workspaceId]);
    const [me] = await m.query(`SELECT count(*)::int as n FROM market_estimates WHERE opportunity_id=$1 AND workspace_id=$2`, [input.opportunityId, input.workspaceId]);
    const evidenceCount = Number(ev?.n ?? 0); const verifiedCount = Number(ev?.verified ?? 0); const compCount = Number(co?.n ?? 0); const estCount = Number(me?.n ?? 0);
    const latestObserved = ev?.latest_observed ? new Date(ev.latest_observed).toISOString() : null;
    const { confidence, stale, stalePenalty } = computeEvidenceConfidence({ evidenceCount, verifiedCount, estimateCount: estCount, latestObservedAt: latestObserved, staleAfterDays: config.staleAfterDays });
    const clamp = (v: number) => Math.max(0, Math.min(100, v));
    const demand = clamp(45 + evidenceCount * 8);
    const monetization = clamp(35 + estCount * 15);
    const competition = clamp(75 - compCount * 8);
    const intent = clamp(50 + evidenceCount * 5);
    const execution = 70;
    const fit = 65;
    const scored = computeOpportunityScore({ dimensions: { demand, monetization, competition, intent, execution, fit }, config, stale });
    const total = scored.totalScore;
    const scoreId = randomUUID();
    const modelVersion = input.modelVersion ?? 'worker-v1';
    const scoringConfigHash = canonicalScoringConfigHash(config);
    await m.query(
      `INSERT INTO opportunity_scores (id,workspace_id,opportunity_id,model_version,total_score,demand_score,monetization_score,competition_score,intent_score,execution_score,fit_score,confidence_score,factors,scoring_version,risk_level,explanations,inputs)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16::jsonb,$17::jsonb)`,
      [scoreId, input.workspaceId, input.opportunityId, modelVersion, total, demand, monetization, competition, intent, execution, fit, confidence,
        JSON.stringify({ weights: scored.weights, scoringConfigHash, evidenceCount, verifiedCount, compCount, estCount, stale, stalePenalty, staleTotalPenalty: scored.staleTotalPenalty, weightedBase: scored.weightedBase, staleAfterDays: config.staleAfterDays, expiredEvidenceExcluded: true, latestObserved, idempotencyKey: input.idempotencyKey ?? null }),
        config.version, scored.riskLevel,
        JSON.stringify({ formula: scored.formula, note: 'deterministic proxy from non-expired stored evidence', freshnessPenalty: stale ? EVIDENCE_STALE_PENALTY : 0, staleTotalPenalty: scored.staleTotalPenalty, staleAfterDays: config.staleAfterDays }),
        JSON.stringify({ evidenceCount, verifiedCount, compCount, estCount, stale, stalePenalty, expiredEvidenceExcluded: true })]
    );
    await m.query(`UPDATE opportunities SET current_score=$1, confidence_score=$2, status=CASE WHEN status IN ('discovered','enriching','enriched') THEN 'evaluated' ELSE status END, updated_at=now() WHERE id=$3 AND workspace_id=$4`, [total, confidence, input.opportunityId, input.workspaceId]);
    await m.query(`INSERT INTO outbox_events (workspace_id,event_type,aggregate_type,aggregate_id,payload) VALUES ($1,'opportunity.scored','opportunity',$2,$3::jsonb)`, [input.workspaceId, input.opportunityId, JSON.stringify({ opportunityId: input.opportunityId, scoreId, totalScore: total, confidenceScore: confidence, modelVersion, scoringVersion: config.version, source:'worker', stale, staleTotalPenalty: scored.staleTotalPenalty })]);
    return { scoreId, totalScore: total, confidenceScore: confidence, scoringVersion: config.version, stale, staleTotalPenalty: scored.staleTotalPenalty, deduped: false };
  });
}


function clamp(v: number) { return Math.max(0, Math.min(100, v)); }

export async function handleKeywordEnrichment(input: { workspaceId: string; keywordId: string; idempotencyKey?: string }) {
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const kw = (await m.query(`SELECT id, term, language, country FROM keywords WHERE workspace_id=$1 AND id=$2 LIMIT 1`, [input.workspaceId, input.keywordId]))[0];
    if (!kw) throw new Error('Keyword not found');
    const observedOn = new Date().toISOString().slice(0, 10);
    const existing = await m.query(`SELECT id FROM keyword_metrics WHERE workspace_id=$1 AND keyword_id=$2 AND source=$3 AND observed_on=$4 LIMIT 1`, [input.workspaceId, input.keywordId, 'worker-mock', observedOn]);
    if (existing[0]) return { keywordId: input.keywordId, deduped: true, metricId: existing[0].id };
    const base = Math.min(5000, 200 + kw.term.length * 120);
    const difficulty = (30 + (kw.term.length % 40)).toFixed(2);
    const cpc = (0.5 + (kw.term.length % 20) / 4).toFixed(4);
    const metricId = randomUUID();
    await m.query(
      `INSERT INTO keyword_metrics (id, workspace_id, keyword_id, source, observed_on, search_volume, difficulty, cpc, currency, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
      [metricId, input.workspaceId, input.keywordId, 'worker-mock', observedOn, base, difficulty, cpc, 'USD', JSON.stringify({ provider: 'mock-search', language: kw.language, country: kw.country, idempotencyKey: input.idempotencyKey ?? null })],
    );
    await m.query(`INSERT INTO outbox_events (workspace_id,event_type,aggregate_type,aggregate_id,payload) VALUES ($1,'keyword.enriched','keyword',$2,$3::jsonb)`, [input.workspaceId, input.keywordId, JSON.stringify({ keywordId: input.keywordId, metricId, source: 'worker-mock', observedOn })]);
    return { keywordId: input.keywordId, metricId, observedOn, searchVolume: base };
  });
}

export async function handleCompetitorAnalysis(input: { workspaceId: string; opportunityId: string; idempotencyKey?: string }) {
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const opp = (await m.query(`SELECT id, title, market, language FROM opportunities WHERE workspace_id=$1 AND id=$2 LIMIT 1`, [input.workspaceId, input.opportunityId]))[0];
    if (!opp) throw new Error('Opportunity not found');
    const since = new Date(Date.now() - 1000*60*60*24).toISOString();
    const existing = await m.query(`SELECT id FROM competitor_observations WHERE workspace_id=$1 AND opportunity_id=$2 AND competitor=$3 AND observed_at >= $4 LIMIT 1`, [input.workspaceId, input.opportunityId, 'example-competitor.com', since]);
    if (existing[0]) return { opportunityId: input.opportunityId, deduped: true, observationId: existing[0].id };
    const obsId = randomUUID();
    const observedAt = new Date().toISOString();
    await m.query(
      `INSERT INTO competitor_observations (id, workspace_id, opportunity_id, competitor, competitor_url, competitor_type, page_url, estimated_traffic, content_depth_score, observed_features, observed_at, metrics)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12::jsonb)`,
      [obsId, input.workspaceId, input.opportunityId, 'example-competitor.com', 'https://example-competitor.com', 'direct', 'https://example-competitor.com', '12000', 55, JSON.stringify(['blog','comparison']), observedAt, JSON.stringify({ source: 'worker-mock', market: opp.market, language: opp.language, idempotencyKey: input.idempotencyKey ?? null })],
    );
    const evidenceId = randomUUID();
    await m.query(
      `INSERT INTO opportunity_evidence (id, workspace_id, opportunity_id, evidence_type, title, source_url, source_name, excerpt, verification_status, observed_at, payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
      [evidenceId, input.workspaceId, input.opportunityId, 'competitor', 'Competitor observed: example-competitor.com', 'https://example-competitor.com', 'worker-mock', 'Observed competitor presence for opportunity context', 'provider', observedAt, JSON.stringify({ competitorObservationId: obsId, competitor: 'example-competitor.com' })],
    );
    await m.query(`INSERT INTO outbox_events (workspace_id,event_type,aggregate_type,aggregate_id,payload) VALUES ($1,'opportunity.competitor_observed','opportunity',$2,$3::jsonb)`, [input.workspaceId, input.opportunityId, JSON.stringify({ opportunityId: input.opportunityId, competitorObservationId: obsId, evidenceId, source: 'worker-mock' })]);
    return { opportunityId: input.opportunityId, observationId: obsId, evidenceId };
  });
}

export async function handleMarketEstimation(input: { workspaceId: string; opportunityId: string; idempotencyKey?: string }) {
  return withWorkspaceContext(AppDataSource, { workspaceId: input.workspaceId }, async (m) => {
    const opp = (await m.query(`SELECT id, title, market FROM opportunities WHERE workspace_id=$1 AND id=$2 LIMIT 1`, [input.workspaceId, input.opportunityId]))[0];
    if (!opp) throw new Error('Opportunity not found');
    const existing = await m.query(`SELECT id FROM market_estimates WHERE workspace_id=$1 AND opportunity_id=$2 AND metric_key=$3 AND scenario=$4 AND created_at >= now() - interval '1 day' LIMIT 1`, [input.workspaceId, input.opportunityId, 'monthly_revenue', 'base']);
    if (existing[0]) return { opportunityId: input.opportunityId, deduped: true, estimateId: existing[0].id };
    const id = randomUUID();
    const value = (500 + opp.title.length * 25).toFixed(4);
    await m.query(
      `INSERT INTO market_estimates (id, workspace_id, opportunity_id, metric_key, value, unit, currency_code, scenario, assumptions, source_evidence_ids)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb)`,
      [id, input.workspaceId, input.opportunityId, 'monthly_revenue', value, 'USD', 'USD', 'base', JSON.stringify({ source: 'worker-mock', market: opp.market, idempotencyKey: input.idempotencyKey ?? null }), JSON.stringify([])],
    );
    const evidenceId = randomUUID();
    await m.query(
      `INSERT INTO opportunity_evidence (id, workspace_id, opportunity_id, evidence_type, title, source_name, excerpt, verification_status, observed_at, payload)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
      [evidenceId, input.workspaceId, input.opportunityId, 'market_estimate', 'Base monthly revenue estimate', 'worker-mock', `Estimated monthly revenue ${value} USD (base)`, 'estimated', new Date().toISOString(), JSON.stringify({ marketEstimateId: id, metricKey: 'monthly_revenue', scenario: 'base', value })],
    );
    await m.query(`INSERT INTO outbox_events (workspace_id,event_type,aggregate_type,aggregate_id,payload) VALUES ($1,'opportunity.estimate_added','opportunity',$2,$3::jsonb)`, [input.workspaceId, input.opportunityId, JSON.stringify({ opportunityId: input.opportunityId, estimateId: id, evidenceId, metricKey: 'monthly_revenue', scenario: 'base', source: 'worker-mock' })]);
    return { opportunityId: input.opportunityId, estimateId: id, evidenceId, value };
  });
}
