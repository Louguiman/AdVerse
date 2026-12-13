import type { ChatUsage, CostBreakdown, ModelCapabilities } from './types';

function tokenCostMicros(tokens: number, costPer1kMicros: number): bigint {
  if (tokens <= 0 || costPer1kMicros <= 0) return 0n;
  return (BigInt(tokens) * BigInt(costPer1kMicros) + 500n) / 1000n;
}

export function computeCostMicros(usage: ChatUsage, capabilities: ModelCapabilities): CostBreakdown {
  const inputMicros = tokenCostMicros(usage.inputTokens, capabilities.inputCostPer1kMicros);
  const outputMicros = tokenCostMicros(usage.outputTokens, capabilities.outputCostPer1kMicros);
  return {
    inputMicros: inputMicros.toString(),
    outputMicros: outputMicros.toString(),
    totalMicros: (inputMicros + outputMicros).toString(),
  };
}

export function estimateInputTokens(contentLength: number): number {
  return Math.max(1, Math.ceil(contentLength / 4));
}

/**
 * Upper-bound estimate used only for budget reservation. Uses a conservative
 * 4-chars/token approximation plus the requested output ceiling.
 */
export function estimateMaxCostMicros(
  capabilities: ModelCapabilities,
  inputTokens: number,
  maxOutputTokens: number,
): bigint {
  const boundedOutput = Math.min(maxOutputTokens, capabilities.maxOutputTokens);
  const input = tokenCostMicros(inputTokens, capabilities.inputCostPer1kMicros);
  const output = tokenCostMicros(boundedOutput, capabilities.outputCostPer1kMicros);
  return input + output;
}

export function formatMicrosAsUsd(micros: bigint): string {
  const sign = micros < 0n ? '-' : '';
  const abs = micros < 0n ? -micros : micros;
  const whole = abs / 1_000_000n;
  const fraction = (abs % 1_000_000n).toString().padStart(6, '0');
  return `${sign}${whole}.${fraction}`;
}
