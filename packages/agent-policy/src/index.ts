export function isAgentsEnabled(agentsEnabled?: boolean | null): boolean {
  return Boolean(agentsEnabled);
}

export function canActivateAgentVersion(status: string): boolean {
  return status === 'validated';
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
