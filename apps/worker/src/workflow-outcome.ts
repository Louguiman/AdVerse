import type { EntityManager } from 'typeorm';
import { assessUntrustedText } from '@adverse/agent-policy';
import {
  AgentRun,
  AuditLog,
  Opportunity,
  OpportunityEvidence,
  OpportunityScore,
  OpportunityStatus,
  OutboxEvent,
  SearchIntent,
  WorkflowCheckpoint,
  computeEvidenceContentHash,
} from '@adverse/database';

export interface WorkflowOutcomeRefs {
  materialized: true;
  opportunityId: string;
  evidenceId: string;
  scoreId: string;
  agentRunId: string | null;
}

export interface MaterializeWorkflowOutcomeParams {
  manager: EntityManager;
  workspaceId: string;
  workflowRunId: string;
  definitionId: string;
  graphKey: string;
  input: Record<string, unknown>;
  requestedBy: string | null;
  agentRunId: string | null;
  config: Record<string, unknown>;
}

const FACTOR_KEYS = ['demand', 'monetization', 'competition', 'intent', 'execution', 'fit'] as const;
const DEFAULT_FACTOR = 70;
const WEIGHTS: Record<(typeof FACTOR_KEYS)[number], number> = {
  demand: 0.2,
  monetization: 0.2,
  competition: 0.15,
  intent: 0.15,
  execution: 0.15,
  fit: 0.15,
};

function asText(value: unknown, maxLength: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLength) || fallback;
}

function asFactor(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_FACTOR;
  return Math.min(100, Math.max(0, parsed));
}

function asMoneyString(value: number): string {
  return value.toFixed(2);
}

function asSearchIntent(value: unknown): SearchIntent | null {
  const allowed: SearchIntent[] = [SearchIntent.INFORMATIONAL, SearchIntent.COMMERCIAL, SearchIntent.TRANSACTIONAL, SearchIntent.NAVIGATIONAL];
  return allowed.includes(value as SearchIntent) ? (value as SearchIntent) : null;
}

export async function materializeWorkflowOutcome(params: MaterializeWorkflowOutcomeParams): Promise<WorkflowOutcomeRefs | null> {
  if (params.graphKey !== 'opportunity-discovery' || params.config.materializeOutcome === false) return null;
  const { manager: m, workspaceId, workflowRunId, definitionId, graphKey, input, requestedBy, agentRunId } = params;

  const existingRows = await m.query(
    `SELECT state FROM workflow_checkpoints
      WHERE workspace_id = $1 AND run_id = $2 AND node_key = $3 AND metadata->>'kind' = $4
      ORDER BY sequence DESC LIMIT 1`,
    [workspaceId, workflowRunId, 'outcome.materialized', 'workflow_outcome'],
  ) as Array<{ state?: WorkflowOutcomeRefs }>;
  if (existingRows.length > 0 && existingRows[0].state?.opportunityId) {
    return { ...existingRows[0].state, materialized: true };
  }

  let agentClaim = `Workflow-discovered signal from ${graphKey}`;
  let injectionSignals: string[] = [];
  if (agentRunId) {
    const agentRun = await m.getRepository(AgentRun).findOne({ where: { id: agentRunId, workspaceId } as any });
    const outputText = asText((agentRun?.output as { text?: unknown } | null)?.text, 2000, '');
    if (outputText) {
      const assessment = assessUntrustedText(outputText, { maxLength: 2000 });
      injectionSignals = assessment.signals;
      if (!assessment.suspected && assessment.sanitized) agentClaim = assessment.sanitized;
    }
  }

  const market = asText(input.market, 80, '');
  const fallbackTitle = market ? `${market} opportunity` : `${graphKey} opportunity`;
  const title = asText(input.title, 180, fallbackTitle);
  const slug = asText(input.slug, 180, `workflow-${workflowRunId}`);
  const summary = asText(input.summary, 2000, agentClaim);
  const factorsInput = (input.factors && typeof input.factors === 'object' ? input.factors : {}) as Record<string, unknown>;
  const factors = FACTOR_KEYS.reduce<Record<(typeof FACTOR_KEYS)[number], number>>((acc, key) => {
    acc[key] = asFactor(factorsInput[key]);
    return acc;
  }, { demand: DEFAULT_FACTOR, monetization: DEFAULT_FACTOR, competition: DEFAULT_FACTOR, intent: DEFAULT_FACTOR, execution: DEFAULT_FACTOR, fit: DEFAULT_FACTOR });
  const total = FACTOR_KEYS.reduce((sum, key) => sum + factors[key] * WEIGHTS[key], 0);
  const confidence = 38;
  const intent = asSearchIntent(input.intent);
  const requestedFactors = {
    ...factors,
    confidenceScore: confidence,
    modelVersion: `workflow:${graphKey}`.slice(0, 60),
  };

  const opportunityRepo = m.getRepository(Opportunity);
  const opportunity = await opportunityRepo.save(opportunityRepo.create({
    workspaceId,
    title,
    slug,
    proposition: asText(input.proposition, 2000, summary),
    summary,
    market: market || null,
    language: asText(input.language, 12, 'en'),
    intent,
    recommendedAssetType: asText(input.recommendedAssetType, 60, '') || null,
    currencyCode: asText(input.currencyCode, 3, '') || null,
    status: OpportunityStatus.EVALUATED,
    currentScore: asMoneyString(total),
    confidenceScore: asMoneyString(confidence),
    createdBy: requestedBy,
  }));

  const evidenceRepo = m.getRepository(OpportunityEvidence);
  const evidenceSourceName = `workflow:${graphKey}`.slice(0, 180);
  const evidence = await evidenceRepo.save(evidenceRepo.create({
    workspaceId,
    opportunityId: opportunity.id,
    signalId: null,
    evidenceType: 'workflow_signal',
    title: `Discovery signal from ${graphKey}`.slice(0, 255),
    sourceUrl: null,
    sourceName: evidenceSourceName,
    excerpt: agentClaim,
    contentHash: computeEvidenceContentHash({ evidenceType: 'workflow_signal', claim: agentClaim, sourceName: evidenceSourceName }),
    verificationStatus: 'unverified',
    observedAt: new Date(),
    expiresAt: null,
    payload: { claim: agentClaim, workflowRunId, definitionId, graphKey, agentRunId, promptInjectionSignals: injectionSignals },
  }));

  const scoreRepo = m.getRepository(OpportunityScore);
  const score = await scoreRepo.save(scoreRepo.create({
    workspaceId,
    opportunityId: opportunity.id,
    modelVersion: `workflow:${graphKey}`.slice(0, 60),
    scoringVersion: '1.0.0',
    totalScore: asMoneyString(total),
    demandScore: asMoneyString(factors.demand),
    monetizationScore: asMoneyString(factors.monetization),
    competitionScore: asMoneyString(factors.competition),
    intentScore: asMoneyString(factors.intent),
    executionScore: asMoneyString(factors.execution),
    fitScore: asMoneyString(factors.fit),
    confidenceScore: asMoneyString(confidence),
    riskLevel: total >= 70 ? 'low' : total >= 50 ? 'medium' : 'high',
    factors: { weights: WEIGHTS, values: factors, evidenceCount: 1, verifiedEvidenceCount: 0 },
    explanations: {
      formula: '0.20D+0.20M+0.15C+0.15I+0.15E+0.15F',
      confidence: '30 + 8*evidence + 6*verifiedEvidence + 5*estimates (clamped)',
      source: 'workflow outcome',
    },
    inputs: { workflowRunId, graphKey, agentRunId, factors: requestedFactors, promptInjectionSignals: injectionSignals },
    createdBy: requestedBy,
  }));

  const refs: WorkflowOutcomeRefs = {
    materialized: true,
    opportunityId: opportunity.id,
    evidenceId: evidence.id,
    scoreId: score.id,
    agentRunId,
  };

  const seqRows = await m.query(
    `SELECT COALESCE(MAX(sequence), -1) + 1 AS seq FROM workflow_checkpoints WHERE workspace_id = $1 AND run_id = $2`,
    [workspaceId, workflowRunId],
  ) as Array<{ seq: number }>;
  await m.getRepository(WorkflowCheckpoint).save({
    workspaceId,
    runId: workflowRunId,
    sequence: Number(seqRows[0]?.seq ?? 0),
    nodeKey: 'outcome.materialized',
    state: refs,
    metadata: { kind: 'workflow_outcome', graphKey, workflowRunId },
  } as any);

  await m.getRepository(AuditLog).insert({
    workspaceId,
    actorId: requestedBy,
    action: 'workflow.outcome_materialized',
    resourceType: 'opportunity',
    resourceId: opportunity.id,
    metadata: { workflowRunId, graphKey, evidenceId: evidence.id, scoreId: score.id },
  } as any);
  for (const event of [
    { eventType: 'opportunity.discovered', aggregateType: 'opportunity', aggregateId: opportunity.id, payload: { opportunityId: opportunity.id, title, workflowRunId } },
    { eventType: 'opportunity.evidence_added', aggregateType: 'opportunity', aggregateId: opportunity.id, payload: { opportunityId: opportunity.id, evidenceId: evidence.id, evidenceType: 'workflow_signal', workflowRunId } },
    { eventType: 'opportunity.scored', aggregateType: 'opportunity', aggregateId: opportunity.id, payload: { opportunityId: opportunity.id, scoreId: score.id, totalScore: asMoneyString(total), workflowRunId } },
  ]) {
    await m.getRepository(OutboxEvent).insert({
      workspaceId,
      eventType: event.eventType,
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      payload: { workspaceId, ...event.payload },
    } as any);
  }

  return refs;
}
