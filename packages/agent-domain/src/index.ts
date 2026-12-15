import { createHash } from 'node:crypto';

const REQUIRED_TOOL_KEYS = ['objective', 'instructions'];

export interface ValidationResult { valid: boolean; errors: string[] }
export function validateAgentVersion(input: { objective?: string; instructions?: string; inputSchema?: unknown; outputSchema?: unknown; toolKeys?: unknown }): ValidationResult {
  const errors: string[] = [];
  if (!input.objective || !input.objective.trim()) errors.push('objective is required');
  if (!input.instructions || !input.instructions.trim()) errors.push('instructions is required');
  else if (input.instructions.trim().length < 10) errors.push('instructions must be at least 10 characters');
  if (input.inputSchema !== undefined && !isPlainObject(input.inputSchema)) errors.push('inputSchema must be an object');
  if (input.outputSchema !== undefined && !isPlainObject(input.outputSchema)) errors.push('outputSchema must be an object');
  if (input.toolKeys !== undefined && !Array.isArray(input.toolKeys)) errors.push('toolKeys must be an array');
  return { valid: errors.length === 0, errors };
}

export function computeChecksum(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value, Object.keys(value as Record<string, unknown>).sort())).digest('hex');
}

export function parseEvaluationScore(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const score = Number(value);
  return Number.isFinite(score) ? score : null;
}

export function isPassingEvaluation(input: {
  status: string;
  score?: string | number | null;
  passed?: boolean | null;
}, minimumScore = 0): boolean {
  if (input.status !== 'passed' || input.passed === false) return false;
  const score = parseEvaluationScore(input.score);
  return score !== null && score >= minimumScore;
}

export function bestPassingEvaluationScore(evaluations: Array<{
  status: string;
  score?: string | number | null;
  passed?: boolean | null;
}>, minimumScore = 0): number | null {
  const scores = evaluations
    .filter((evaluation) => isPassingEvaluation(evaluation, minimumScore))
    .map((evaluation) => parseEvaluationScore(evaluation.score))
    .filter((score): score is number => score !== null);
  return scores.length > 0 ? Math.max(...scores) : null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
