import type { ValidateAgentVersionInput, ValidationResult } from '@adverse/agent-contracts';

export function validateAgentVersion(input: ValidateAgentVersionInput): ValidationResult {
  const errors: string[] = [];
  if (!input.objective || !input.objective.trim()) errors.push('objective is required');
  if (!input.instructions || !input.instructions.trim()) errors.push('instructions is required');
  else if (input.instructions.trim().length < 10) errors.push('instructions must be at least 10 characters');
  if (input.inputSchema !== undefined && !isPlainObject(input.inputSchema)) errors.push('inputSchema must be an object');
  if (input.outputSchema !== undefined && !isPlainObject(input.outputSchema)) errors.push('outputSchema must be an object');
  if (input.toolKeys !== undefined && !Array.isArray(input.toolKeys)) errors.push('toolKeys must be an array');
  return { valid: errors.length === 0, errors };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
