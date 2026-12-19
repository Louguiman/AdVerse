const SENSITIVE_KEYS = new Set([
  'password', 'secret', 'token', 'authorization', 'apikey', 'accesskey', 'privatekey',
  'ssn', 'email', 'emailaddress', 'phone', 'phonenumber', 'address', 'ipaddress',
  'dateofbirth', 'creditcard', 'cardnumber', 'cvv', 'iban', 'cookie', 'sessionid',
]);

export const DEFAULT_ANALYTICS_ALLOWED_KEYS = [
  'path', 'url', 'route', 'page', 'title', 'value', 'amount', 'metricKey', 'currency',
  'category', 'label', 'durationMs', 'status', 'reason', 'device', 'country', 'language',
  'result', 'streamKey', 'sourceKey',
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function looksSensitiveValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.includes('@')
    || /^\+?\d[\d\s().-]{7,}$/.test(trimmed)
    || /\b(?:sk|pk|ghp|AIza)[A-Za-z0-9_-]{10,}/.test(trimmed);
}

function sanitizeValue(value: unknown, allowed: Set<string>, depth: number): unknown {
  if (typeof value === 'string') {
    return looksSensitiveValue(value) ? undefined : value.slice(0, 256);
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, allowed, depth + 1)).filter((item) => item !== undefined);
  }
  if (value && typeof value === 'object' && depth < 3) {
    return sanitizeObject(value as Record<string, unknown>, allowed, depth + 1);
  }
  return undefined;
}

function sanitizeObject(payload: Record<string, unknown>, allowed: Set<string>, depth: number): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    const normalized = normalizeKey(key);
    if (!allowed.has(normalized) || SENSITIVE_KEYS.has(normalized)) continue;
    const sanitized = sanitizeValue(value, allowed, depth);
    if (sanitized !== undefined) output[key] = sanitized;
  }
  return output;
}

export function sanitizeAnalyticsPayload(
  payload: Record<string, unknown>,
  allowedKeys: string[] = DEFAULT_ANALYTICS_ALLOWED_KEYS,
): Record<string, unknown> {
  return sanitizeObject(payload, new Set(allowedKeys.map(normalizeKey)), 0);
}
