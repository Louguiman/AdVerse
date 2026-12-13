import { isAgentVersionActivatable } from '@adverse/agent-contracts';
import { bestEvaluationScore, countPassingEvaluations } from '@adverse/agent-domain';
import type { AgentEvaluationOutcome } from '@adverse/agent-domain';

export interface ActivationPolicyConfig {
  requirePassingEvaluation: boolean;
  minimumScore?: number;
}

export interface ActivationInput {
  versionStatus: string;
  activePromptCount: number;
  evaluations: AgentEvaluationOutcome[];
  policy: ActivationPolicyConfig;
}

export interface ActivationDecision {
  allowed: boolean;
  reasons: string[];
  passingEvaluations: number;
  bestScore: number | null;
}

export const DEFAULT_ACTIVATION_POLICY: ActivationPolicyConfig = {
  requirePassingEvaluation: true,
};

/**
 * Registry-level regression gate. Versions must be validated and (by default)
 * have at least one passing evaluation before they can be activated.
 */
export function evaluateActivationPolicy(input: ActivationInput): ActivationDecision {
  const reasons: string[] = [];
  if (!isAgentVersionActivatable(input.versionStatus)) {
    reasons.push('only validated versions can be activated');
  }
  if (input.activePromptCount < 1) {
    reasons.push('at least one active prompt is required');
  }

  const passingEvaluations = countPassingEvaluations(input.evaluations);
  const bestScore = bestEvaluationScore(input.evaluations);
  if (input.policy.requirePassingEvaluation && passingEvaluations < 1) {
    reasons.push('a passing evaluation is required before activation');
  }
  if (input.policy.minimumScore !== undefined) {
    if (bestScore === null || bestScore < input.policy.minimumScore) {
      reasons.push(`no evaluation meets the minimum score of ${input.policy.minimumScore}`);
    }
  }

  return { allowed: reasons.length === 0, reasons, passingEvaluations, bestScore };
}
