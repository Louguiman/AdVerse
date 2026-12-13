import type { AIProviderAdapter, AdapterInvocationContext, ChatRequest, ChatResponse, ChatUsage } from '../types';

export interface MockAdapterOptions {
  failTimes?: number;
  content?: string | ((request: ChatRequest) => string);
  usage?: Partial<ChatUsage>;
}

export class MockAdapter implements AIProviderAdapter {
  readonly provider = 'mock';
  private calls = 0;

  constructor(private readonly options: MockAdapterOptions = {}) {}

  get callCount(): number {
    return this.calls;
  }

  async chat(request: ChatRequest, _context: AdapterInvocationContext): Promise<ChatResponse> {
    this.calls += 1;
    if (this.options.failTimes !== undefined && this.calls <= this.options.failTimes) {
      throw new Error('mock provider failure');
    }
    const content =
      typeof this.options.content === 'function'
        ? this.options.content(request)
        : this.options.content ?? JSON.stringify({ ok: true, model: request.model });
    const inputChars = request.messages.reduce((total, message) => total + message.content.length, 0);
    return {
      model: request.model,
      provider: this.provider,
      content,
      usage: {
        inputTokens: this.options.usage?.inputTokens ?? Math.max(1, Math.ceil(inputChars / 4)),
        outputTokens: this.options.usage?.outputTokens ?? Math.max(1, Math.ceil(content.length / 4)),
      },
      raw: { mock: true },
    };
  }
}
