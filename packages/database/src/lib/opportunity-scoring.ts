import { createHash } from 'node:crypto';

export interface OpportunityScoreWeights {
  demand: number;
  monetization: number;
  competition: number;
  intent: number;
  execution: number;
  fit: number;
}

export type OpportunityScoreDimensions = OpportunityScoreWeights;

export interface RiskThresholds {
  low: number;
  medium: number;
}

export interface OpportunityScoringConfigShape {
  key: string;
  version: string;
  weights: OpportunityScoreWeights;
  staleTotalPenaltyPoints: number;
  staleAfterDays: number;
  riskThresholds: RiskThresholds;
}

export const DEFAULT_SCORING_CONFIG_KEY = 'default';

export const DEFAULT_SCORING_CONFIG: OpportunityScoringConfigShape = {
  key: DEFAULT_SCORING_CONFIG_KEY,
  version: '1.0.0',
  weights: { demand: 0.2, monetization: 0.2, competition: 0.15, intent: 0.15, execution: 0.15, fit: 0.15 },
  staleTotalPenaltyPoints: 5,
  staleAfterDays: 45,
  riskThresholds: { low: 70, medium: 50 },
};

export const SCORING_CONFIG_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/;
export const SCORING_CONFIG_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,59}$/;

const WEIGHT_KEYS: Array<keyof OpportunityScoreWeights> = ['demand', 'monetization', 'competition', 'intent', 'execution', 'fit'];
const WEIGHT_SUM_TOLERANCE = 1e-6;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function validateScoringConfigShape(input: OpportunityScoringConfigShape): OpportunityScoringConfigShape {
  const key = input.key?.trim();
  if (!key || !SCORING_CONFIG_KEY_PATTERN.test(key)) {
    throw new Error('Scoring config key must match ^[a-z0-9][a-z0-9_-]{0,59}$');
  }
  const version = input.version?.trim();
  if (!version || !SCORING_CONFIG_VERSION_PATTERN.test(version)) {
    throw new Error('Scoring config version must match ^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$');
  }
  if (!input.weights || typeof input.weights !== 'object') {
    throw new Error('Scoring config weights are required');
  }
  const rawWeights: number[] = [];
  for (const k of WEIGHT_KEYS) {
    const w = input.weights[k];
    if (typeof w !== 'number' || !Number.isFinite(w) || w < 0 || w > 1) {
      throw new Error(`Scoring weight '${k}' must be a number between 0 and 1`);
    }
    rawWeights.push(w);
  }
  const sum = rawWeights.reduce((acc, w) => acc + w, 0);
  if (Math.abs(sum - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new Error('Scoring weights must sum to 1');
  }
  const weights = WEIGHT_KEYS.reduce<OpportunityScoreWeights>((acc, k) => {
    acc[k] = round6(input.weights[k] / sum);
    return acc;
  }, { demand: 0, monetization: 0, competition: 0, intent: 0, execution: 0, fit: 0 });

  if (typeof input.staleTotalPenaltyPoints !== 'number' || !Number.isFinite(input.staleTotalPenaltyPoints)
    || input.staleTotalPenaltyPoints < 0 || input.staleTotalPenaltyPoints > 100) {
    throw new Error('staleTotalPenaltyPoints must be a number between 0 and 100');
  }
  if (!Number.isInteger(input.staleAfterDays) || input.staleAfterDays < 1 || input.staleAfterDays > 365) {
    throw new Error('staleAfterDays must be an integer between 1 and 365');
  }
  const { low, medium } = input.riskThresholds ?? { low: NaN, medium: NaN };
  if (typeof low !== 'number' || typeof medium !== 'number' || !Number.isFinite(low) || !Number.isFinite(medium)
    || low <= 0 || low > 100 || medium < 0 || medium >= low) {
    throw new Error('Risk thresholds must satisfy 0 <= medium < low <= 100');
  }

  return {
    key,
    version,
    weights,
    staleTotalPenaltyPoints: round2(input.staleTotalPenaltyPoints),
    staleAfterDays: input.staleAfterDays,
    riskThresholds: { low: round2(low), medium: round2(medium) },
  };
}

export function canonicalScoringConfigHash(config: OpportunityScoringConfigShape): string {
  const canonical = JSON.stringify([
    config.key,
    config.version,
    WEIGHT_KEYS.map((k) => config.weights[k]),
    config.staleTotalPenaltyPoints,
    config.staleAfterDays,
    config.riskThresholds.low,
    config.riskThresholds.medium,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export function computeOpportunityScore(input: {
  dimensions: OpportunityScoreDimensions;
  config: OpportunityScoringConfigShape;
  stale: boolean;
}): {
  totalScore: number;
  weightedBase: number;
  staleTotalPenalty: number;
  riskLevel: 'low' | 'medium' | 'high';
  formula: string;
  weights: OpportunityScoreWeights;
} {
  const { config, dimensions } = input;
  const weights = config.weights;
  let raw = 0;
  for (const k of WEIGHT_KEYS) {
    const v = dimensions[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`Dimension '${k}' must be a finite number`);
    }
    raw += weights[k] * clamp(v, 0, 100);
  }
  const weightedBase = round2(clamp(raw, 0, 100));
  const staleTotalPenalty = input.stale ? config.staleTotalPenaltyPoints : 0;
  const totalScore = round2(clamp(weightedBase - staleTotalPenalty, 0, 100));
  const riskLevel = totalScore >= config.riskThresholds.low ? 'low' : totalScore >= config.riskThresholds.medium ? 'medium' : 'high';
  const formula = `${weights.demand}*demand + ${weights.monetization}*monetization + ${weights.competition}*competition + ${weights.intent}*intent + ${weights.execution}*execution + ${weights.fit}*fit - staleTotalPenalty`;
  return { totalScore, weightedBase, staleTotalPenalty, riskLevel, formula, weights };
}
