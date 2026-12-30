import { createHash } from 'crypto';

export const MONETIZATION_PROVIDER_CAPABILITIES = ['ads', 'affiliate', 'sponsorship', 'leadgen'] as const;
export const MONETIZATION_SECRET_REF_PATTERN = /^(env:|vault:|secret:)[A-Za-z0-9_./-]{1,127}$/;

const KEY_PATTERN = /^[a-z][a-zA-Z0-9_]{1,39}$/;

export function canonicalMonetizationScoringHash(
  weights: Record<string, number>,
  thresholds: Record<string, number>,
): string {
  const canonical = {
    weights: Object.entries(weights).sort(([a], [b]) => a.localeCompare(b)),
    thresholds: Object.entries(thresholds).sort(([a], [b]) => a.localeCompare(b)),
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function validateMonetizationScoringConfig(
  weights: Record<string, unknown>,
  thresholds: Record<string, unknown> = {},
): asserts weights is Record<string, number> {
  const keys = Object.keys(weights);
  if (keys.length < 1 || keys.length > 10) throw new Error('weights must contain between 1 and 10 factors');
  let sum = 0;
  for (const key of keys) {
    if (!KEY_PATTERN.test(key)) throw new Error(`Invalid weight factor: ${key}`);
    const value = weights[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1) {
      throw new Error(`Invalid weight for ${key}`);
    }
    sum += value;
  }
  if (sum <= 0) throw new Error('weights sum must be positive');
  for (const [key, value] of Object.entries(thresholds)) {
    if (!['approve', 'recommend'].includes(key) || typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
      throw new Error(`Invalid threshold: ${key}`);
    }
  }
  const approve = typeof thresholds.approve === 'number' ? thresholds.approve : 80;
  const recommend = typeof thresholds.recommend === 'number' ? thresholds.recommend : 60;
  if (approve < recommend) throw new Error('approve threshold must be >= recommend threshold');
}

export function computeMonetizationAssessment(
  weights: Record<string, number>,
  thresholds: Record<string, number>,
  inputs: Record<string, unknown>,
): { score: string; recommendation: Record<string, unknown>; rationale: Record<string, unknown> } {
  let weighted = 0;
  let totalWeight = 0;
  const contributions: Record<string, number> = {};
  for (const [key, weight] of Object.entries(weights)) {
    const raw = inputs[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    if (raw < 0 || raw > 100) throw new Error(`Invalid input for ${key}: must be between 0 and 100`);
    weighted += raw * weight;
    totalWeight += weight;
    contributions[key] = Number((raw * weight).toFixed(4));
  }
  if (totalWeight === 0) throw new Error('No valid scoring inputs provided');
  const score = Number((weighted / totalWeight).toFixed(4));
  const approve = typeof thresholds.approve === 'number' ? thresholds.approve : 80;
  const recommend = typeof thresholds.recommend === 'number' ? thresholds.recommend : 60;
  const decision = score >= approve ? 'approve' : score >= recommend ? 'recommend' : 'reject';
  return {
    score: score.toFixed(4),
    recommendation: {
      decision,
      suggestedChannels: decision === 'reject' ? [] : ['ads', 'affiliate'],
      activation: 'manual_approval_required',
      note: 'Recommendation only; no channel activation performed.',
    },
    rationale: { contributions, totalWeight, approveThreshold: approve, recommendThreshold: recommend },
  };
}
