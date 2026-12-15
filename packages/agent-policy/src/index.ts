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
