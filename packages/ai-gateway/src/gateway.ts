import { randomUUID } from 'node:crypto';
import { BudgetExceededError, type BudgetGuard } from './budget';
import { CircuitBreaker } from './circuit-breaker';
import { computeCostMicros, estimateInputTokens, estimateMaxCostMicros } from './cost';
import { redactText } from './redact';
import { ModelRegistry, ModelRouter, type ModelRequirements } from './registry';
import { extractJson, validateJsonSchema } from './schema';
import {
  modelKey,
  type AIProviderAdapter,
  type ChatRequest,
  type ChatResponse,
  type CostBreakdown,
  type ModelCapabilities,
} from './types';

export class AIGatewayError extends Error {
  constructor(
    message: string,
    public readonly causes: string[] = [],
  ) {
    super(message);
    this.name = 'AIGatewayError';
  }
}

export class JsonSchemaValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`response failed json schema validation: ${errors.join('; ')}`);
    this.name = 'JsonSchemaValidationError';
  }
}

export type AITraceEventType =
  | 'route'
  | 'attempt'
  | 'retry'
  | 'fallback'
  | 'skip'
  | 'success'
  | 'budget'
  | 'error';

export interface AITraceEvent {
  type: AITraceEventType;
  requestId: string;
  task?: string;
  model?: string;
  provider?: string;
  attempt?: number;
  message?: string;
  usage?: { inputTokens: number; outputTokens: number };
  costMicros?: string;
}

export interface AIGatewayOptions {
  registry: ModelRegistry;
  adapters: AIProviderAdapter[];
  router?: ModelRouter;
  budget?: BudgetGuard;
  breaker?: CircuitBreaker;
  retries?: number;
  timeoutMs?: number;
  defaultMaxOutputTokens?: number;
  tracer?: (event: AITraceEvent) => void;
  sleep?: (ms: number) => Promise<void>;
  requestIdFactory?: () => string;
}

export interface ExecuteOptions {
  task?: string;
  requestId?: string;
  preferredModels?: string[];
}

export interface GatewayResult {
  response: ChatResponse;
  capabilities: ModelCapabilities;
  cost: CostBreakdown;
  attempts: number;
  fallbackUsed: boolean;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class AIGateway {
  private readonly adapters = new Map<string, AIProviderAdapter>();
  private readonly retries: number;
  private readonly timeoutMs: number;
  private readonly defaultMaxOutputTokens: number;
  private readonly breaker: CircuitBreaker;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly requestIdFactory: () => string;

  constructor(private readonly options: AIGatewayOptions) {
    for (const adapter of options.adapters) this.adapters.set(adapter.provider, adapter);
    this.retries = options.retries ?? 2;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.defaultMaxOutputTokens = options.defaultMaxOutputTokens ?? 512;
    this.breaker = options.breaker ?? new CircuitBreaker();
    this.sleep = options.sleep ?? defaultSleep;
    this.requestIdFactory = options.requestIdFactory ?? randomUUID;
  }

  registerAdapter(adapter: AIProviderAdapter): void {
    this.adapters.set(adapter.provider, adapter);
  }

  async execute(request: ChatRequest, options: ExecuteOptions = {}): Promise<GatewayResult> {
    if (request.messages.length === 0) throw new AIGatewayError('at least one message is required');
    const requestId = options.requestId ?? this.requestIdFactory();
    const maxOutputTokens = request.maxOutputTokens ?? this.defaultMaxOutputTokens;
    const inputTokens = estimateInputTokens(
      request.messages.reduce((total, message) => total + message.content.length, 0),
    );
    const requirements: ModelRequirements = {
      requireJson: request.jsonSchema !== undefined,
      requireTools: (request.tools?.length ?? 0) > 0,
      minContextTokens: inputTokens + maxOutputTokens,
      minOutputTokens: maxOutputTokens,
      preferredModels: options.preferredModels,
    };

    let candidates: ModelCapabilities[];
    try {
      candidates = this.options.router
        ? this.options.router.candidates(options.task, requirements)
        : this.options.registry.require(requirements);
    } catch (error) {
      this.trace({ type: 'error', requestId, task: options.task, message: redactText(String(error)) });
      throw error;
    }
    this.trace({
      type: 'route',
      requestId,
      task: options.task,
      message: candidates.map(modelKey).join(','),
    });

    const causes: string[] = [];
    let lastError: unknown;
    let fallbackUsed = false;

    for (const candidate of candidates) {
      const adapter = this.adapters.get(candidate.provider);
      if (!adapter) {
        causes.push(`${modelKey(candidate)}: no adapter registered`);
        this.trace({ type: 'skip', requestId, task: options.task, model: candidate.model, provider: candidate.provider, message: 'no adapter' });
        continue;
      }
      if (!this.breaker.canRequest(modelKey(candidate))) {
        causes.push(`${modelKey(candidate)}: circuit open`);
        this.trace({ type: 'skip', requestId, task: options.task, model: candidate.model, provider: candidate.provider, message: 'circuit open' });
        continue;
      }

      const estimate = estimateMaxCostMicros(candidate, inputTokens, maxOutputTokens);
      try {
        this.options.budget?.reserve(estimate);
      } catch (error) {
        if (error instanceof BudgetExceededError) {
          causes.push(`${modelKey(candidate)}: budget exceeded`);
          this.trace({ type: 'budget', requestId, task: options.task, model: candidate.model, provider: candidate.provider, message: 'budget exceeded' });
          continue;
        }
        throw error;
      }

      let attempt = 0;
      let attempted = false;
      let settled = false;
      try {
        while (attempt <= this.retries) {
          attempt += 1;
          attempted = true;
          this.trace({ type: 'attempt', requestId, task: options.task, model: candidate.model, provider: candidate.provider, attempt });
          try {
            const response = await this.invoke(adapter, request, requestId);
            if (request.jsonSchema) {
              const parsed = extractJson(response.content);
              const validation = validateJsonSchema(parsed, request.jsonSchema);
              if (!validation.valid) throw new JsonSchemaValidationError(validation.errors);
            }
            const cost = computeCostMicros(response.usage, candidate);
            this.options.budget?.settle(estimate, BigInt(cost.totalMicros));
            settled = true;
            this.breaker.onSuccess(modelKey(candidate));
            this.trace({
              type: 'success',
              requestId,
              task: options.task,
              model: candidate.model,
              provider: candidate.provider,
              attempt,
              usage: response.usage,
              costMicros: cost.totalMicros,
            });
            return { response, capabilities: candidate, cost, attempts: attempt, fallbackUsed };
          } catch (error) {
            lastError = error;
            const message = redactText(error instanceof Error ? error.message : String(error));
            if (attempt <= this.retries) {
              this.trace({ type: 'retry', requestId, task: options.task, model: candidate.model, provider: candidate.provider, attempt, message });
              await this.sleep(100 * 2 ** (attempt - 1));
            } else {
              this.breaker.onFailure(modelKey(candidate));
              causes.push(`${modelKey(candidate)}: ${message}`);
            }
          }
        }
      } finally {
        if (!settled) this.options.budget?.release(estimate);
      }

      if (attempted && candidate !== candidates[candidates.length - 1]) {
        fallbackUsed = true;
        this.trace({ type: 'fallback', requestId, task: options.task, model: candidate.model, provider: candidate.provider });
      }
    }

    throw new AIGatewayError(
      'all capable models failed',
      causes.length > 0 ? causes : [redactText(lastError instanceof Error ? lastError.message : 'unknown error')],
    );
  }

  private async invoke(adapter: AIProviderAdapter, request: ChatRequest, requestId: string): Promise<ChatResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await adapter.chat(request, { signal: controller.signal, requestId });
    } finally {
      clearTimeout(timer);
    }
  }

  private trace(event: AITraceEvent): void {
    this.options.tracer?.(event);
  }
}
