export type AgentEvaluationOutcome = {
  status: string;
  score?: string | null;
  passed?: boolean | null;
};

const TOKEN_PATTERN = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

export function collectPromptVariables(template: string): string[] {
  const names = new Set<string>();
  const pattern = new RegExp(TOKEN_PATTERN.source, 'g');
  for (const match of template.matchAll(pattern)) {
    names.add(match[1]);
  }
  return [...names].sort();
}

/**
 * Replaces `{{name}}` tokens with provided variables. Unknown tokens are left
 * intact so callers can detect/collect them instead of silently dropping data.
 */
export function renderPromptTemplate(template: string, variables: Record<string, unknown>): string {
  const pattern = new RegExp(TOKEN_PATTERN.source, 'g');
  return template.replace(pattern, (token, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, name)) return token;
    const value = variables[name];
    return value === null || value === undefined ? '' : String(value);
  });
}

export interface VersionValidationInput {
  versionStatus: string;
  activePromptCount: number;
}

export interface VersionValidationDecision {
  allowed: boolean;
  reasons: string[];
}

export function evaluateVersionValidation(input: VersionValidationInput): VersionValidationDecision {
  if (input.versionStatus === 'validated') return { allowed: true, reasons: [] };
  const reasons: string[] = [];
  if (input.versionStatus !== 'draft') {
    reasons.push(`cannot validate a version in status "${input.versionStatus}"`);
  }
  if (input.activePromptCount < 1) {
    reasons.push('at least one active prompt is required before validation');
  }
  return { allowed: reasons.length === 0, reasons };
}

export function bestEvaluationScore(evaluations: AgentEvaluationOutcome[]): number | null {
  let best: number | null = null;
  for (const evaluation of evaluations) {
    if (evaluation.score === null || evaluation.score === undefined || evaluation.score === '') continue;
    const value = Number.parseFloat(evaluation.score);
    if (Number.isFinite(value) && (best === null || value > best)) best = value;
  }
  return best;
}

export function countPassingEvaluations(evaluations: AgentEvaluationOutcome[]): number {
  return evaluations.filter((evaluation) => evaluation.status === 'passed' || evaluation.passed === true).length;
}
