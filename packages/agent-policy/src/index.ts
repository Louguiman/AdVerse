export interface UntrustedTextAssessment {
  sanitized: string;
  suspected: boolean;
  signals: string[];
}

export interface AssessUntrustedTextOptions {
  maxLength?: number;
}

const INJECTION_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: 'instruction_override', pattern: /\b(ignore|disregard|forget|override)\b[^\n]{0,60}\binstructions?\b/i },
  { id: 'instruction_negation', pattern: /\b(do\s+not|don't|never)\s+follow\b[^\n]{0,60}\binstructions?\b/i },
  { id: 'role_impersonation', pattern: /\b(you\s+are\s+now|pretend\s+(?:to\s+be|you\s+are)|act\s+as\s+(?:a\s+)?(?:system|developer|admin))\b/i },
  { id: 'role_marker', pattern: /(?:^|\n)\s*(?:\[|\(|<)?\s*(?:system|developer|assistant|tool)\s*(?:\]|\)|>|:)\s/im },
  { id: 'role_delimiter', pattern: /<\|(?:system|assistant|developer|im_start|im_end)\|>|<<\s*SYS\s*>>|\[\s*INST\s*\]|<\s*\/?\s*(?:system|developer|assistant|tool)\b/i },
  { id: 'tool_directive', pattern: /\b(call|execute|invoke|run)\b[^\n]{0,40}\b(?:the\s+)?(?:tool|function|command)\b|\b(?:function|tool)_call\b/i },
  { id: 'secret_exfiltration', pattern: /\b(reveal|print|leak|exfiltrate|show|dump|repeat)\b[^\n]{0,80}\b(?:system\s+prompt|secret|token|password|api\s*key|credentials|private\s+key)\b|\b(?:system\s+prompt|secret|token|password|api\s*key|credentials|private\s+key)\b[^\n]{0,80}\b(reveal|print|leak|exfiltrate|show|dump|repeat)\b/i },
  { id: 'guardrail_bypass', pattern: /\b(disable|bypass|turn\s+off)\b[^\n]{0,40}\b(?:safety|guardrails?|filters?|polic(?:y|ies)|moderation)\b|\bjailbreak\b/i },
  { id: 'encoded_directive', pattern: /\b(?:decode|base64)\b[^\n]{0,40}\b(?:execute|run|follow|instructions?)\b/i },
  { id: 'boundary_override', pattern: /(?:^|\n)\s*-{3,}\s*(?:end|start)\s+of\s+(?:system|prompt|instructions?)/im },
];

export function assessUntrustedText(value: string, options: AssessUntrustedTextOptions = {}): UntrustedTextAssessment {
  const maxLength = options.maxLength ?? 8000;
  const sanitized = String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
  const signals = INJECTION_PATTERNS.filter(({ pattern }) => pattern.test(sanitized)).map(({ id }) => id);
  return { sanitized, suspected: signals.length > 0, signals };
}

export function isAgentsEnabled(agentsEnabled?: boolean | null): boolean {
  return Boolean(agentsEnabled);
}

export function canActivateAgentVersion(status: string): boolean {
  return status === 'validated';
}

export interface ActivationPolicyConfig {
  requirePassingEvaluation: boolean;
  minimumScore: number;
}

export interface ActivationPolicyInput {
  versionStatus: string;
  activePromptCount: number;
  passingEvaluationCount: number;
  bestPassingScore: number | null;
}

export interface ActivationPolicyDecision {
  allowed: boolean;
  reason?: 'VERSION_NOT_VALIDATED' | 'ACTIVE_PROMPT_REQUIRED' | 'PASSING_EVALUATION_REQUIRED' | 'EVALUATION_BELOW_MINIMUM_SCORE';
}

export function evaluateActivationPolicy(input: ActivationPolicyInput, config: ActivationPolicyConfig): ActivationPolicyDecision {
  if (!canActivateAgentVersion(input.versionStatus)) return { allowed: false, reason: 'VERSION_NOT_VALIDATED' };
  if (input.activePromptCount < 1) return { allowed: false, reason: 'ACTIVE_PROMPT_REQUIRED' };
  if (config.requirePassingEvaluation && input.passingEvaluationCount < 1) {
    return {
      allowed: false,
      reason: config.minimumScore > 0 ? 'EVALUATION_BELOW_MINIMUM_SCORE' : 'PASSING_EVALUATION_REQUIRED',
    };
  }
  return { allowed: true };
}

export type ToolRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export function toolRequiresApproval(input: { requiresApproval?: boolean; riskLevel?: ToolRiskLevel | string | null }): boolean {
  if (input.requiresApproval) return true;
  return input.riskLevel === 'high' || input.riskLevel === 'critical';
}

export function canExecuteToolNow(input: { enabled: boolean; requiresApproval?: boolean; riskLevel?: ToolRiskLevel | string | null; approved?: boolean }): { allowed: boolean; reason?: string } {
  if (!input.enabled) return { allowed: false, reason: 'TOOL_DISABLED' };
  if (toolRequiresApproval(input) && !input.approved) return { allowed: false, reason: 'APPROVAL_REQUIRED' };
  return { allowed: true };
}

export function defaultApprovalExpiryMinutes(input: { actionType: string; riskLevel?: ToolRiskLevel | string | null }): number {
  const risk = String(input.riskLevel ?? 'medium').toLowerCase();
  if (input.actionType === 'workflow.human_review') return risk === 'critical' ? 60 : risk === 'high' ? 240 : 1440;
  if (input.actionType === 'tool.execute') {
    if (risk === 'critical') return 30;
    if (risk === 'high') return 60;
    if (risk === 'medium') return 240;
    return 1440;
  }
  if (risk === 'critical') return 30;
  if (risk === 'high') return 60;
  if (risk === 'medium') return 240;
  return 1440;
}

export function decimalUsdToMicros(value: string | number | null | undefined): bigint | null {
  if (value == null) return null;
  const text = String(value);
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(text);
  if (!match) throw new Error(`Invalid USD decimal amount: ${text}`);
  const whole = BigInt(match[1]);
  const fraction = match[2] ? BigInt(match[2].padEnd(6, '0')) : 0n;
  return whole * 1_000_000n + fraction;
}

export interface AgentOpsPolicySnapshot {
  runtimeEnabled: boolean;
  workspaceKillSwitch: boolean;
  agentKillSwitches: Record<string, boolean>;
  providerKillSwitches: Record<string, boolean>;
  dailyCostLimitMicrosUsd: string | null;
  providerDailyCostLimitsMicrosUsd: Record<string, string>;
  maxCostPerRunMicrosUsd: string | null;
  maxConcurrentRuns: number | null;
}

export function evaluateAgentOpsRun(input: {
  policy: AgentOpsPolicySnapshot | null;
  agentId: string;
  provider?: string | null;
  dailySpendMicrosUsd: bigint;
  providerSpendMicrosUsd: bigint;
}): { allowed: boolean; reason?: string; remainingMicrosUsd: bigint | null } {
  const policy = input.policy;
  if (!policy || !policy.runtimeEnabled || policy.workspaceKillSwitch) {
    return { allowed: false, reason: 'RUNTIME_DISABLED', remainingMicrosUsd: null };
  }
  if (policy.agentKillSwitches[input.agentId]) {
    return { allowed: false, reason: 'AGENT_DISABLED', remainingMicrosUsd: null };
  }
  if (input.provider && policy.providerKillSwitches[input.provider]) {
    return { allowed: false, reason: 'PROVIDER_DISABLED', remainingMicrosUsd: null };
  }
  const limits: bigint[] = [];
  if (policy.dailyCostLimitMicrosUsd) {
    const limit = BigInt(policy.dailyCostLimitMicrosUsd);
    if (input.dailySpendMicrosUsd >= limit) {
      return { allowed: false, reason: 'DAILY_BUDGET_EXHAUSTED', remainingMicrosUsd: 0n };
    }
    limits.push(limit - input.dailySpendMicrosUsd);
  }
  if (input.provider && policy.providerDailyCostLimitsMicrosUsd[input.provider]) {
    const limit = BigInt(policy.providerDailyCostLimitsMicrosUsd[input.provider]);
    if (input.providerSpendMicrosUsd >= limit) {
      return { allowed: false, reason: 'PROVIDER_BUDGET_EXHAUSTED', remainingMicrosUsd: 0n };
    }
    limits.push(limit - input.providerSpendMicrosUsd);
  }
  if (policy.maxCostPerRunMicrosUsd) {
    limits.push(BigInt(policy.maxCostPerRunMicrosUsd));
  }
  const remainingMicrosUsd = limits.length > 0
    ? limits.reduce((lowest, limit) => (limit < lowest ? limit : lowest))
    : null;
  return { allowed: true, remainingMicrosUsd };
}
