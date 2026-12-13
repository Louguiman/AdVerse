export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string;
  name?: string;
}

export type JsonSchemaType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

export interface JsonSchema {
  type?: JsonSchemaType;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
}

export interface ToolDefinition {
  name: string;
  description?: string;
  parameters: JsonSchema;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  jsonSchema?: JsonSchema;
  tools?: ToolDefinition[];
  metadata?: Record<string, string>;
}

export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResponse {
  model: string;
  provider: string;
  content: string;
  usage: ChatUsage;
  raw?: unknown;
}

export interface ModelCapabilities {
  model: string;
  provider: string;
  contextWindow: number;
  maxOutputTokens: number;
  supportsJson: boolean;
  supportsTools: boolean;
  /** Integer micro-USD (1e-6) per 1k input tokens. */
  inputCostPer1kMicros: number;
  /** Integer micro-USD (1e-6) per 1k output tokens. */
  outputCostPer1kMicros: number;
  /** Relative capability tier used to order capable fallbacks. */
  tier: number;
}

export interface AdapterInvocationContext {
  signal?: AbortSignal;
  requestId: string;
}

export interface AIProviderAdapter {
  readonly provider: string;
  chat(request: ChatRequest, context: AdapterInvocationContext): Promise<ChatResponse>;
}

export interface CostBreakdown {
  inputMicros: string;
  outputMicros: string;
  totalMicros: string;
}

export function modelKey(capabilities: Pick<ModelCapabilities, 'provider' | 'model'>): string {
  return `${capabilities.provider}:${capabilities.model}`;
}
