const SENSITIVE_KEY_PATTERN = /(^|_)(authorization|token|secret|password|passwd|pwd|apikey|api_key|access_token|refresh_token|signature|code)(_|$)/i;
const BEARER_PATTERN = /\b(bearer)\s+[^\s,;]+/gi;
const BASIC_PATTERN = /\b(basic)\s+[^\s,;]+/gi;
const KEY_VALUE_PATTERN = /(authorization|access_token|refresh_token|api_key|apikey|token|secret|password|passwd|pwd|signature|code)(\s*[:=]\s*)([^\s,;&]+)/gi;
const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;

export type LogLevel = 'info' | 'warn' | 'error';

export interface RedactionOptions {
  keys?: string[];
  values?: string[];
}

function isSensitiveKey(key: string, extraKeys: string[]): boolean {
  const normalized = key.toLowerCase();
  return SENSITIVE_KEY_PATTERN.test(normalized) || extraKeys.some((extra) => normalized.includes(extra.toLowerCase()));
}

export function redactString(value: string, options: RedactionOptions = {}): string {
  let redacted = value
    .replace(BEARER_PATTERN, '$1 [REDACTED]')
    .replace(BASIC_PATTERN, '$1 [REDACTED]')
    .replace(KEY_VALUE_PATTERN, '$1$2[REDACTED]')
    .replace(EMAIL_PATTERN, '[REDACTED]');
  for (const secret of options.values ?? []) {
    if (secret) redacted = redacted.split(secret).join('[REDACTED]');
  }
  return redacted;
}

export function redactLogValue(value: unknown, options: RedactionOptions = {}, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactString(value, options);
  if (Array.isArray(value)) return value.map((item) => redactLogValue(item, options, seen));
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);
  const output: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    output[key] = isSensitiveKey(key, options.keys ?? []) ? '[REDACTED]' : redactLogValue(nested, options, seen);
  }
  return output;
}

export function logLevelForStatus(status: number): LogLevel {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

export interface StructuredLogger {
  log(level: LogLevel, event: string, fields?: Record<string, unknown>): void;
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

export function createStructuredLogger(
  context: Record<string, unknown> = {},
  options: RedactionOptions = {},
  write: (line: string) => void = (line) => console.log(line),
): StructuredLogger {
  return {
    log(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
      const entry = {
        level,
        event,
        service: 'adverse-api',
        ...context,
        ...fields,
        timestamp: new Date().toISOString(),
      };
      write(JSON.stringify(redactLogValue(entry, options)));
    },
    info(event: string, fields?: Record<string, unknown>): void {
      this.log('info', event, fields);
    },
    warn(event: string, fields?: Record<string, unknown>): void {
      this.log('warn', event, fields);
    },
    error(event: string, fields?: Record<string, unknown>): void {
      this.log('error', event, fields);
    },
  };
}
