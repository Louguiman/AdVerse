import { redactText } from '../redact';
import type { AIProviderAdapter, AdapterInvocationContext, ChatRequest, ChatResponse } from '../types';

interface OpenRouterChoice {
  message?: { content?: string | null };
}

interface OpenRouterResponse {
  model?: string;
  choices?: OpenRouterChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OpenRouterAdapterOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  referer?: string;
  title?: string;
}

export class ProviderHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`provider request failed with status ${status}: ${redactText(body, 200)}`);
    this.name = 'ProviderHttpError';
  }
}

/**
 * OpenRouter exposes an OpenAI-compatible chat completions API, so the same
 * adapter shape works for OpenRouter and direct OpenAI-compatible endpoints.
 */
export class OpenRouterAdapter implements AIProviderAdapter {
  readonly provider = 'openrouter';

  constructor(private readonly options: OpenRouterAdapterOptions) {
    if (!options.apiKey) throw new Error('OpenRouterAdapter requires an api key');
  }

  async chat(request: ChatRequest, context: AdapterInvocationContext): Promise<ChatResponse> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const baseUrl = (this.options.baseUrl ?? 'https://openrouter.ai/api/v1').replace(/\/$/, '');
    const body: Record<string, unknown> = {
      model: request.model,
      messages: request.messages,
    };
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.maxOutputTokens !== undefined) body.max_tokens = request.maxOutputTokens;
    if (request.jsonSchema) body.response_format = { type: 'json_object' };
    if (request.tools?.length) {
      body.tools = request.tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
    }

    const headers: Record<string, string> = {
      authorization: `Bearer ${this.options.apiKey}`,
      'content-type': 'application/json',
    };
    if (this.options.referer) headers['http-referer'] = this.options.referer;
    if (this.options.title) headers['x-title'] = this.options.title;

    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: context.signal,
    });
    if (!response.ok) {
      throw new ProviderHttpError(response.status, await response.text());
    }
    const payload = (await response.json()) as OpenRouterResponse;
    const content = payload.choices?.[0]?.message?.content ?? '';
    return {
      model: payload.model ?? request.model,
      provider: this.provider,
      content,
      usage: {
        inputTokens: payload.usage?.prompt_tokens ?? 0,
        outputTokens: payload.usage?.completion_tokens ?? 0,
      },
      raw: payload,
    };
  }
}
