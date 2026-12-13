export type AgentDefinitionStatus = 'draft' | 'active' | 'deprecated' | 'archived';
export type AgentVersionStatus = 'draft' | 'validated' | 'active' | 'deprecated';
export type AgentPromptStatus = 'draft' | 'active' | 'archived';
export type AgentToolRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type AgentResourceStatus = 'active' | 'disabled' | 'archived';
export type AgentEvaluationStatus = 'pending' | 'running' | 'passed' | 'failed' | 'error';

export interface AgentDefinition {
  id?: string;
  workspaceId: string;
  key: string;
  name: string;
  description?: string | null;
  category?: string | null;
  status?: AgentDefinitionStatus;
  currentVersionId?: string | null;
  createdBy?: string | null;
}

export interface AgentVersion {
  id?: string;
  workspaceId: string;
  agentDefinitionId: string;
  version: number;
  status?: AgentVersionStatus;
  objective: string;
  instructions: string;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  modelPolicyId?: string | null;
  toolKeys?: string[];
  definition?: Record<string, unknown>;
  validationErrors?: Record<string, unknown> | null;
  checksum?: string | null;
  validatedAt?: Date | null;
  activatedAt?: Date | null;
  createdBy?: string | null;
}

export interface AgentToolDefinition {
  id?: string;
  workspaceId: string;
  key: string;
  name: string;
  description?: string | null;
  category?: string | null;
  version?: number;
  status?: AgentResourceStatus;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  riskLevel?: AgentToolRiskLevel;
  requiresApproval?: boolean;
  createdBy?: string | null;
}

export interface AgentModelPolicy {
  id?: string;
  workspaceId: string;
  key: string;
  name: string;
  description?: string | null;
  version?: number;
  status?: AgentResourceStatus;
  allowedModels?: string[];
  routing?: Record<string, unknown>;
  budget?: Record<string, unknown>;
  createdBy?: string | null;
}

export interface AgentEvaluation {
  id?: string;
  workspaceId: string;
  agentDefinitionId?: string | null;
  agentVersionId: string;
  datasetKey: string;
  status?: AgentEvaluationStatus;
  score?: string | null;
  metrics?: Record<string, unknown>;
  results?: Record<string, unknown>;
  evaluatedBy?: string | null;
  evaluatedAt?: Date | null;
}

export interface ValidateAgentVersionInput {
  objective?: string;
  instructions?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  toolKeys?: unknown;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}
