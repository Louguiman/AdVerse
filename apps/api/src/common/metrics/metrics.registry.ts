const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_ID_PATTERN = /^[0-9a-f]{16,}$/i;
const NUMERIC_ID_PATTERN = /^\d+$/;

export type AuthFailureReason = 'invalid_credentials' | 'invalid_refresh_token' | 'missing_user';

interface DurationMetric {
  buckets: number[];
  sumSeconds: number;
  count: number;
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export function normalizeRequestPath(rawPath: string): string {
  const path = rawPath.split('?')[0] || '/';
  const normalized = path
    .split('/')
    .map((segment) => {
      if (!segment) return '';
      if (UUID_PATTERN.test(segment) || HEX_ID_PATTERN.test(segment) || NUMERIC_ID_PATTERN.test(segment)) return ':id';
      return segment;
    })
    .join('/');
  return normalized || '/';
}

class MetricsRegistry {
  private readonly requestCounts = new Map<string, number>();
  private readonly durationMetrics = new Map<string, DurationMetric>();
  private readonly unhandledErrors = new Map<string, number>();
  private readonly authFailures = new Map<string, number>();

  reset(): void {
    this.requestCounts.clear();
    this.durationMetrics.clear();
    this.unhandledErrors.clear();
    this.authFailures.clear();
  }

  recordAuthFailure(reason: AuthFailureReason): void {
    const label = `reason="${reason}"`;
    this.authFailures.set(label, (this.authFailures.get(label) ?? 0) + 1);
  }

  recordUnhandledError(path: string): void {
    const label = `path="${escapeLabelValue(normalizeRequestPath(path))}"`;
    this.unhandledErrors.set(label, (this.unhandledErrors.get(label) ?? 0) + 1);
  }

  recordRequest(method: string, path: string, status: number, durationMs: number): void {
    const labels = this.requestLabels(method, path, status);
    this.requestCounts.set(labels, (this.requestCounts.get(labels) ?? 0) + 1);

    const metric = this.durationMetrics.get(labels) ?? {
      buckets: BUCKETS.map(() => 0),
      sumSeconds: 0,
      count: 0,
    };
    const durationSeconds = Math.max(0, durationMs) / 1000;
    for (let index = 0; index < BUCKETS.length; index += 1) {
      if (durationSeconds <= BUCKETS[index]) {
        metric.buckets[index] += 1;
        break;
      }
    }
    metric.sumSeconds += durationSeconds;
    metric.count += 1;
    this.durationMetrics.set(labels, metric);
  }

  render(): string {
    const lines = [
      '# HELP http_server_requests_total Total HTTP requests handled by the API.',
      '# TYPE http_server_requests_total counter',
    ];
    for (const [labels, count] of [...this.requestCounts.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      lines.push(`http_server_requests_total{${labels}} ${count}`);
    }

    lines.push('# HELP http_server_request_duration_seconds HTTP request duration in seconds.');
    lines.push('# TYPE http_server_request_duration_seconds histogram');
    for (const [labels, metric] of [...this.durationMetrics.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      let cumulative = 0;
      for (let index = 0; index < BUCKETS.length; index += 1) {
        cumulative += metric.buckets[index];
        lines.push(`http_server_request_duration_seconds_bucket{le="${BUCKETS[index]}",${labels}} ${cumulative}`);
      }
      lines.push(`http_server_request_duration_seconds_bucket{le="+Inf",${labels}} ${metric.count}`);
      lines.push(`http_server_request_duration_seconds_sum{${labels}} ${metric.sumSeconds}`);
      lines.push(`http_server_request_duration_seconds_count{${labels}} ${metric.count}`);
    }

    lines.push('# HELP api_unhandled_errors_total Unhandled server errors reported by the API.');
    lines.push('# TYPE api_unhandled_errors_total counter');
    for (const [labels, count] of [...this.unhandledErrors.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      lines.push(`api_unhandled_errors_total{${labels}} ${count}`);
    }

    lines.push('# HELP api_auth_failures_total Unauthorized authentication failures reported by the API.');
    lines.push('# TYPE api_auth_failures_total counter');
    for (const [labels, count] of [...this.authFailures.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      lines.push(`api_auth_failures_total{${labels}} ${count}`);
    }
    return `${lines.join('\n')}\n`;
  }

  private requestLabels(method: string, path: string, status: number): string {
    return `method="${escapeLabelValue(method)}",path="${escapeLabelValue(path)}",status="${status}"`;
  }
}

export const metricsRegistry = new MetricsRegistry();
