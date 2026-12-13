import assert from 'node:assert/strict';
import { MockAdapter } from './adapters/mock';
import { OpenRouterAdapter } from './adapters/openrouter';
import { InMemoryBudgetGuard } from './budget';
import { CircuitBreaker } from './circuit-breaker';
import { computeCostMicros, estimateMaxCostMicros, formatMicrosAsUsd } from './cost';
import { AIGateway, AIGatewayError } from './gateway';
import { redactText } from './redact';
import { ModelRegistry, NoCapableModelError } from './registry';
import { extractJson, validateJsonSchema } from './schema';
import type {
  AIProviderAdapter,
  AdapterInvocationContext,
  ChatRequest,
  ChatResponse,
  ModelCapabilities,
} from './types';
import { modelKey } from './types';

function capability(overrides: Partial<ModelCapabilities> & Pick<ModelCapabilities, 'provider' | 'model'>): ModelCapabilities {
  return {
    contextWindow: 32_000,
    maxOutputTokens: 4_000,
    supportsJson: true,
    supportsTools: false,
    inputCostPer1kMicros: 0,
    outputCostPer1kMicros: 0,
    tier: 0,
    ...overrides,
  };
}

function reply(provider: string, model: string, content: string, inputTokens = 10, outputTokens = 5): ChatResponse {
  return { provider, model, content, usage: { inputTokens, outputTokens } };
}

class ScriptedAdapter implements AIProviderAdapter {
  calls = 0;

  constructor(
    readonly provider: string,
    private readonly responder: (request: ChatRequest, call: number) => Promise<ChatResponse> | ChatResponse,
  ) {}

  async chat(request: ChatRequest, _context: AdapterInvocationContext): Promise<ChatResponse> {
    this.calls += 1;
    return this.responder(request, this.calls);
  }
}

const noSleep = async () => undefined;

async function testRegistryAndCost() {
  const registry = new ModelRegistry([
    capability({ provider: 'a', model: 'free', tier: 0 }),
    capability({ provider: 'a', model: 'json', supportsJson: true, tier: 1, inputCostPer1kMicros: 150, outputCostPer1kMicros: 600 }),
    capability({ provider: 'b', model: 'plain', supportsJson: false, tier: 0 }),
    capability({ provider: 'b', model: 'tools', supportsTools: true, tier: 2 }),
  ]);

  assert.deepEqual(
    registry.candidates({ requireJson: true }).map(modelKey),
    ['a:free', 'a:json', 'b:tools'],
  );
  assert.deepEqual(registry.candidates({ requireTools: true }).map(modelKey), ['b:tools']);
  assert.throws(() => registry.require({ minContextTokens: 10_000_000 }), NoCapableModelError);

  const jsonModel = registry.get('a', 'json');
  assert.ok(jsonModel);
  const cost = computeCostMicros({ inputTokens: 1000, outputTokens: 500 }, jsonModel);
  assert.deepEqual(cost, { inputMicros: '150', outputMicros: '300', totalMicros: '450' });
  assert.equal(formatMicrosAsUsd(1_234_567n), '1.234567');
  assert.ok(estimateMaxCostMicros(jsonModel, 1000, 500) > 0n);
}

function testSchema() {
  const schema = {
    type: 'object' as const,
    required: ['name', 'count'],
    additionalProperties: false,
    properties: {
      name: { type: 'string' as const, minLength: 1 },
      count: { type: 'integer' as const, minimum: 0 },
    },
  };
  assert.equal(validateJsonSchema({ name: 'ok', count: 2 }, schema).valid, true);
  const invalid = validateJsonSchema({ name: '', count: -1, extra: true }, schema);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((error) => error.includes('count')));
  assert.ok(invalid.errors.some((error) => error.includes('extra')));

  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('prefix {"a":1} suffix'), { a: 1 });
  assert.throws(() => extractJson('no json here'), /did not contain JSON/);
}

async function testGatewaySuccessSettlesBudget() {
  const registry = new ModelRegistry([capability({ provider: 'paid', model: 'm1', inputCostPer1kMicros: 150, outputCostPer1kMicros: 600 })]);
  const adapter = new ScriptedAdapter('paid', () => reply('paid', 'm1', '{"ok":true}', 1000, 500));
  const budget = new InMemoryBudgetGuard(1_000_000n);
  const traces: string[] = [];
  const gateway = new AIGateway({
    registry,
    adapters: [adapter],
    budget,
    tracer: (event) => traces.push(event.type),
    sleep: noSleep,
  });

  const result = await gateway.execute({
    model: 'm1',
    messages: [{ role: 'user', content: 'hello' }],
    jsonSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } },
  });
  assert.equal(result.response.content, '{"ok":true}');
  assert.equal(result.attempts, 1);
  assert.equal(budget.spentMicros(), 450n);
  assert.equal(budget.reservedMicros(), 0n);
  assert.ok(traces.includes('route'));
  assert.ok(traces.includes('success'));
}

async function testGatewayRetryAndFallback() {
  const primary = capability({ provider: 'primary', model: 'p', tier: 0 });
  const secondary = capability({ provider: 'secondary', model: 's', tier: 1 });
  const registry = new ModelRegistry([primary, secondary]);
  const primaryAdapter = new ScriptedAdapter('primary', () => {
    throw new Error('primary down');
  });
  const secondaryAdapter = new ScriptedAdapter('secondary', () => reply('secondary', 's', 'fallback ok'));
  const gateway = new AIGateway({
    registry,
    adapters: [primaryAdapter, secondaryAdapter],
    retries: 2,
    sleep: noSleep,
  });

  const result = await gateway.execute(
    { model: 'p', messages: [{ role: 'user', content: 'hi' }] },
    { task: 'test', requestId: 'req-1' },
  );
  assert.equal(result.response.content, 'fallback ok');
  assert.equal(result.fallbackUsed, true);
  assert.equal(primaryAdapter.calls, 3);
  assert.equal(secondaryAdapter.calls, 1);

  const retryAdapter = new ScriptedAdapter('primary', (_request, call) => {
    if (call === 1) throw new Error('transient');
    return reply('primary', 'p', 'recovered');
  });
  const retryGateway = new AIGateway({ registry: new ModelRegistry([primary]), adapters: [retryAdapter], retries: 1, sleep: noSleep });
  const retried = await retryGateway.execute({ model: 'p', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(retried.response.content, 'recovered');
  assert.equal(retried.attempts, 2);
}

async function testBudgetGuard() {
  const registry = new ModelRegistry([capability({ provider: 'paid', model: 'm1', inputCostPer1kMicros: 150, outputCostPer1kMicros: 600 })]);
  const adapter = new ScriptedAdapter('paid', () => reply('paid', 'm1', 'should not run'));
  const gateway = new AIGateway({ registry, adapters: [adapter], budget: new InMemoryBudgetGuard(0n), retries: 0, sleep: noSleep });

  await assert.rejects(
    () => gateway.execute({ model: 'm1', messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => {
      assert.ok(error instanceof AIGatewayError);
      assert.ok(error.causes.some((cause) => cause.includes('budget exceeded')));
      return true;
    },
  );
  assert.equal(adapter.calls, 0);
}

async function testSchemaRetry() {
  const registry = new ModelRegistry([capability({ provider: 'mock', model: 'm' })]);
  const adapter = new ScriptedAdapter('mock', (_request, call) =>
    call === 1 ? reply('mock', 'm', '{"ok":1}') : reply('mock', 'm', '{"ok":true}'),
  );
  const gateway = new AIGateway({ registry, adapters: [adapter], retries: 1, sleep: noSleep });
  const result = await gateway.execute({
    model: 'm',
    messages: [{ role: 'user', content: 'hi' }],
    jsonSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } },
  });
  assert.equal(result.attempts, 2);
  assert.equal(result.response.content, '{"ok":true}');

  const bad = new ScriptedAdapter('mock', () => reply('mock', 'm', '{"ok":"nope"}'));
  const failing = new AIGateway({ registry, adapters: [bad], retries: 0, sleep: noSleep });
  await assert.rejects(
    () => failing.execute({
      model: 'm',
      messages: [{ role: 'user', content: 'hi' }],
      jsonSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } },
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIGatewayError);
      assert.ok(error.causes.some((cause) => cause.includes('json schema')));
      return true;
    },
  );
}

async function testCircuitBreakerAndTimeout() {
  const registry = new ModelRegistry([capability({ provider: 'mock', model: 'm' })]);
  const failing = new ScriptedAdapter('mock', () => {
    throw new Error('boom');
  });
  let now = 0;
  const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 100, now: () => now });
  const gateway = new AIGateway({ registry, adapters: [failing], retries: 0, breaker, sleep: noSleep });

  await assert.rejects(() => gateway.execute({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(breaker.state('mock:m'), 'open');
  await assert.rejects(
    () => gateway.execute({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
    (error: unknown) => {
      assert.ok(error instanceof AIGatewayError);
      assert.ok(error.causes.some((cause) => cause.includes('circuit open')));
      return true;
    },
  );
  assert.equal(failing.calls, 1);
  now = 100;
  await assert.rejects(() => gateway.execute({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }));
  assert.equal(failing.calls, 2);

  const timeoutAdapter: AIProviderAdapter = {
    provider: 'mock',
    chat: (_request, context) =>
      new Promise<ChatResponse>((_resolve, reject) => {
        context.signal?.addEventListener('abort', () => reject(new Error('aborted by timeout')));
      }),
  };
  const timeoutGateway = new AIGateway({ registry, adapters: [timeoutAdapter], retries: 0, timeoutMs: 20, sleep: noSleep });
  await assert.rejects(() => timeoutGateway.execute({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }));
}

async function testRedactionAndOpenRouter() {
  assert.equal(redactText('key sk-abcdefghijklmnop and Bearer tok.abc-123'), 'key sk-[REDACTED] and Bearer [REDACTED]');
  assert.ok(redactText('x'.repeat(600)).length <= 501);

  const fetchCalls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    fetchCalls.push({ url: String(url), init });
    return new Response(
      JSON.stringify({
        model: 'openai/gpt-4o-mini',
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 12, completion_tokens: 4 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  const adapter = new OpenRouterAdapter({ apiKey: 'secret', fetchImpl });
  const response = await adapter.chat(
    {
      model: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }],
      jsonSchema: { type: 'object' },
    },
    { requestId: 'r1' },
  );
  assert.equal(response.content, '{"ok":true}');
  assert.equal(response.usage.inputTokens, 12);
  assert.equal(fetchCalls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  const headers = fetchCalls[0].init?.headers as Record<string, string>;
  assert.equal(headers.authorization, 'Bearer secret');

  const errorFetch = (async () => new Response('bad key sk-abcdefghijklmnop', { status: 401 })) as typeof fetch;
  const failing = new OpenRouterAdapter({ apiKey: 'secret', fetchImpl: errorFetch });
  await assert.rejects(
    () => failing.chat({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }, { requestId: 'r2' }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes('sk-abcdefghijklmnop'));
      return true;
    },
  );

  const mock = new MockAdapter({ usage: { inputTokens: 1, outputTokens: 1 } });
  const mockResponse = await mock.chat({ model: 'mock-v1', messages: [{ role: 'user', content: 'hi' }] }, { requestId: 'r3' });
  assert.equal(mockResponse.provider, 'mock');
  assert.equal(mock.callCount, 1);
}

async function main() {
  await testRegistryAndCost();
  testSchema();
  await testGatewaySuccessSettlesBudget();
  await testGatewayRetryAndFallback();
  await testBudgetGuard();
  await testSchemaRetry();
  await testCircuitBreakerAndTimeout();
  await testRedactionAndOpenRouter();
  console.log('ai-gateway spec: OK');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
