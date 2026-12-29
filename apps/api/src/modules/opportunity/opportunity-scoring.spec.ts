import 'reflect-metadata';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCORING_CONFIG,
  LAUNCHABLE_OPPORTUNITY_STATUSES,
  OpportunityStatus,
  canTransitionOpportunity,
  canonicalScoringConfigHash,
  computeEvidenceConfidence,
  computeOpportunityScore,
  statusAfterScoring,
  validateManualTransition,
  validateScoringConfigShape,
} from '@adverse/database';
import type { OpportunityScoringConfigShape } from '@adverse/database';

function expectThrows(fn: () => unknown, match?: RegExp): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught instanceof Error, `expected Error${match ? ` matching ${match}` : ''}`);
  if (match) assert.match((caught as Error).message, match);
}

function baseConfig(overrides: Partial<OpportunityScoringConfigShape> = {}): OpportunityScoringConfigShape {
  return {
    ...DEFAULT_SCORING_CONFIG,
    weights: { ...DEFAULT_SCORING_CONFIG.weights },
    riskThresholds: { ...DEFAULT_SCORING_CONFIG.riskThresholds },
    ...overrides,
  };
}

function run(): void {
  const validatedDefault = validateScoringConfigShape(DEFAULT_SCORING_CONFIG);
  assert.equal(validatedDefault.version, '1.0.0');
  assert.equal(validatedDefault.staleTotalPenaltyPoints, 5);

  expectThrows(() => validateScoringConfigShape(baseConfig({ weights: { demand: 0.5, monetization: 0.2, competition: 0.15, intent: 0.15, execution: 0.15, fit: 0.15 } })), /sum to 1/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ weights: { demand: -0.05, monetization: 0.35, competition: 0.15, intent: 0.15, execution: 0.2, fit: 0.2 } })), /between 0 and 1/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ staleTotalPenaltyPoints: -1 })), /staleTotalPenaltyPoints/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ staleTotalPenaltyPoints: 101 })), /staleTotalPenaltyPoints/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ staleAfterDays: 0 })), /staleAfterDays/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ staleAfterDays: 10.5 })), /staleAfterDays/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ riskThresholds: { low: 60, medium: 60 } })), /Risk thresholds/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ riskThresholds: { low: 101, medium: 50 } })), /Risk thresholds/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ version: 'bad version' })), /version/);
  expectThrows(() => validateScoringConfigShape(baseConfig({ key: 'UPPER' })), /key/);

  const hashA = canonicalScoringConfigHash(DEFAULT_SCORING_CONFIG);
  const hashB = canonicalScoringConfigHash(baseConfig());
  assert.equal(hashA, hashB);
  assert.match(hashA, /^[0-9a-f]{64}$/);
  assert.notEqual(hashA, canonicalScoringConfigHash(baseConfig({ staleTotalPenaltyPoints: 8 })));
  assert.notEqual(hashA, canonicalScoringConfigHash(baseConfig({ version: '2.0.0' })));
  assert.notEqual(hashA, canonicalScoringConfigHash(baseConfig({ weights: { demand: 0.25, monetization: 0.15, competition: 0.15, intent: 0.15, execution: 0.15, fit: 0.15 } })));

  const dims = { demand: 80, monetization: 70, competition: 60, intent: 75, execution: 85, fit: 90 };
  const fresh = computeOpportunityScore({ dimensions: dims, config: DEFAULT_SCORING_CONFIG, stale: false });
  assert.equal(fresh.weightedBase, 76.5);
  assert.equal(fresh.totalScore, 76.5);
  assert.equal(fresh.staleTotalPenalty, 0);
  assert.equal(fresh.riskLevel, 'low');

  const stale = computeOpportunityScore({ dimensions: dims, config: DEFAULT_SCORING_CONFIG, stale: true });
  assert.equal(stale.totalScore, 71.5);
  assert.equal(stale.staleTotalPenalty, 5);

  const strictRisk = baseConfig({ staleTotalPenaltyPoints: 12, riskThresholds: { low: 85, medium: 66 } });
  assert.equal(computeOpportunityScore({ dimensions: dims, config: strictRisk, stale: false }).riskLevel, 'medium');
  assert.equal(computeOpportunityScore({ dimensions: dims, config: strictRisk, stale: true }).totalScore, 64.5);
  assert.equal(computeOpportunityScore({ dimensions: dims, config: strictRisk, stale: true }).riskLevel, 'high');

  const fullPenalty = computeOpportunityScore({
    dimensions: { demand: 100, monetization: 100, competition: 100, intent: 100, execution: 100, fit: 100 },
    config: baseConfig({ staleTotalPenaltyPoints: 100 }),
    stale: true,
  });
  assert.equal(fullPenalty.totalScore, 0);
  assert.equal(fullPenalty.riskLevel, 'high');

  const observed20dAgo = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(computeEvidenceConfidence({ evidenceCount: 1, verifiedCount: 1, estimateCount: 0, latestObservedAt: observed20dAgo }).stale, false);
  const shortWindow = computeEvidenceConfidence({ evidenceCount: 1, verifiedCount: 1, estimateCount: 0, latestObservedAt: observed20dAgo, staleAfterDays: 10 });
  assert.equal(shortWindow.stale, true);
  assert.equal(shortWindow.stalePenalty, 10);

  assert.equal(canTransitionOpportunity(OpportunityStatus.DISCOVERED, OpportunityStatus.EVALUATED), true);
  assert.equal(canTransitionOpportunity(OpportunityStatus.EVALUATED, OpportunityStatus.EVALUATED), false);
  assert.equal(canTransitionOpportunity(OpportunityStatus.ARCHIVED, OpportunityStatus.DISCOVERED), false);
  assert.equal(canTransitionOpportunity(OpportunityStatus.LAUNCHED, OpportunityStatus.EVALUATED), false);

  assert.equal(statusAfterScoring(OpportunityStatus.DISCOVERED), OpportunityStatus.EVALUATED);
  assert.equal(statusAfterScoring(OpportunityStatus.ENRICHING), OpportunityStatus.EVALUATED);
  assert.equal(statusAfterScoring(OpportunityStatus.ENRICHED), OpportunityStatus.EVALUATED);
  assert.equal(statusAfterScoring(OpportunityStatus.EVALUATED), OpportunityStatus.EVALUATED);
  assert.equal(statusAfterScoring(OpportunityStatus.APPROVED), OpportunityStatus.APPROVED);
  assert.equal(statusAfterScoring(OpportunityStatus.LAUNCH_PROPOSED), OpportunityStatus.LAUNCH_PROPOSED);
  assert.equal(statusAfterScoring(OpportunityStatus.LAUNCHED), OpportunityStatus.LAUNCHED);
  assert.equal(statusAfterScoring(OpportunityStatus.UNDER_REVIEW), OpportunityStatus.UNDER_REVIEW);

  assert.deepEqual(validateManualTransition(OpportunityStatus.EVALUATED, OpportunityStatus.UNDER_REVIEW), { ok: true });
  assert.equal(validateManualTransition(OpportunityStatus.EVALUATED, OpportunityStatus.APPROVED).ok, false);
  assert.equal(validateManualTransition(OpportunityStatus.EVALUATED, OpportunityStatus.LAUNCH_PROPOSED).ok, false);
  assert.equal(validateManualTransition(OpportunityStatus.APPROVED, OpportunityStatus.LAUNCHED).ok, false);
  assert.equal(validateManualTransition(OpportunityStatus.DISCOVERED, OpportunityStatus.DISCOVERED).ok, false);
  assert.equal(validateManualTransition(OpportunityStatus.DISCOVERED, OpportunityStatus.UNDER_REVIEW).ok, false);
  assert.equal(validateManualTransition(OpportunityStatus.ARCHIVED, OpportunityStatus.DISCOVERED).ok, false);

  assert.deepEqual([...LAUNCHABLE_OPPORTUNITY_STATUSES], [OpportunityStatus.LAUNCH_PROPOSED, OpportunityStatus.PLANNED]);

  console.log('opportunity-scoring spec: OK');
}

run();
