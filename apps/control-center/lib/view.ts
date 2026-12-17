export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function text(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function compact(value: unknown, max = 180): string {
  const raw = text(value);
  return raw.length > max ? `${raw.slice(0, max)}…` : raw;
}

export function idOf(value: unknown): string {
  const row = record(value);
  return text(row.id ?? row.definitionId ?? row.runId ?? row.approvalId ?? row.itemId ?? row.agentDefinitionId);
}

export function titleOf(value: unknown): string {
  const row = record(value);
  return text(row.name ?? row.title ?? row.key ?? row.workflowRunId ?? row.id ?? row.runId ?? row.approvalId ?? row.itemId);
}

export function errorText(value: unknown): string {
  const row = record(value);
  return text(row.error ?? row.message ?? row.errorMessage);
}
