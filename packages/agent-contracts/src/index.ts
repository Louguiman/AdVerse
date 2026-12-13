export type AgentDefinitionStatusValue = 'draft' | 'active' | 'deprecated' | 'archived';
export type AgentVersionStatusValue = 'draft' | 'validated' | 'active' | 'deprecated';
export type AgentPromptStatusValue = 'draft' | 'active' | 'archived';
export type AgentToolRiskLevelValue = 'low' | 'medium' | 'high' | 'critical';
export type AgentResourceStatusValue = 'active' | 'disabled' | 'archived';
export type AgentEvaluationStatusValue = 'pending' | 'running' | 'passed' | 'failed' | 'error';

export const AGENT_DEFINITION_TRANSITIONS: Record<AgentDefinitionStatusValue, AgentDefinitionStatusValue[]> = {
  draft: ['active', 'archived'],
  active: ['deprecated', 'archived'],
  deprecated: ['archived'],
  archived: [],
};

export const AGENT_VERSION_TRANSITIONS: Record<AgentVersionStatusValue, AgentVersionStatusValue[]> = {
  draft: ['validated'],
  validated: ['active'],
  active: ['deprecated'],
  deprecated: [],
};

export function canTransitionAgentDefinition(from: string, to: string): boolean {
  return (AGENT_DEFINITION_TRANSITIONS as Record<string, string[]>)[from]?.includes(to) ?? false;
}

export function canTransitionAgentVersion(from: string, to: string): boolean {
  return (AGENT_VERSION_TRANSITIONS as Record<string, string[]>)[from]?.includes(to) ?? false;
}

/**
 * Versions may only be activated after validation. This is the registry-level
 * gate; runtime budget/eval gates are enforced by later agent-runtime slices.
 */
export function isAgentVersionActivatable(status: string): boolean {
  return status === 'validated';
}

export interface AgentDefinitionContract {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  description: string | null;
  category: string | null;
  status: AgentDefinitionStatusValue;
  metadata: Record<string, unknown>;
}

export interface AgentVersionContract {
  id: string;
  workspaceId: string;
  agentDefinitionId: string;
  version: number;
  status: AgentVersionStatusValue;
  modelPolicyId: string | null;
  config: Record<string, unknown>;
  changelog: string | null;
}

export interface AgentPromptContract {
  id: string;
  workspaceId: string;
  agentVersionId: string;
  key: string;
  status: AgentPromptStatusValue;
  content: string;
  variables: Record<string, unknown>;
}

export interface AgentToolDefinitionContract {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  riskLevel: AgentToolRiskLevelValue;
  requiresApproval: boolean;
  inputSchema: Record<string, unknown>;
  status: AgentResourceStatusValue;
}

export interface AgentModelPolicyContract {
  id: string;
  workspaceId: string;
  key: string;
  name: string;
  provider: string;
  model: string;
  parameters: Record<string, unknown>;
  maxInputTokens: number | null;
  maxOutputTokens: number | null;
  maxCostPerRun: string | null;
  currencyCode: string;
  status: AgentResourceStatusValue;
}

export interface AgentEvaluationContract {
  id: string;
  workspaceId: string;
  agentVersionId: string;
  datasetKey: string | null;
  status: AgentEvaluationStatusValue;
  score: string | null;
  passed: boolean | null;
  results: Record<string, unknown>;
  error: string | null;
}
