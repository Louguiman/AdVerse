import { readFileSync } from 'node:fs';

const alertsFile = new URL('./alerts.yaml', import.meta.url);
const text = readFileSync(alertsFile, 'utf8');
const alertNames = [...text.matchAll(/^\s*- alert:\s*([A-Za-z][A-Za-z0-9_]*)\s*$/gm)].map((m) => m[1]);
const expressions = [...text.matchAll(/^\s*expr:\s*(.+?)\s*$/gm)].map((m) => m[1]);

const requiredAlerts = [
  'AdverseApiDown',
  'AdverseApiHigh5xxRate',
  'AdverseApiHighLatencyP95',
  'AdverseApiUnhandledErrors',
  'AdverseAuthFailureRate',
  'AdverseWorkerDown',
  'AdverseOutboxBacklogOldestAge',
  'AdverseDeadLetterGrowth',
  'AdverseDbUnavailable',
  'AdverseDbProbeSlow',
  'AdverseQueueLagHigh',
  'AdverseQueueMetricsUnavailable',
];
for (const name of requiredAlerts) {
  if (!alertNames.includes(name)) throw new Error(`Missing alert ${name}`);
}
if (alertNames.length !== expressions.length) throw new Error('Alert/expression count mismatch');

const emittedMetrics = new Set([
  'up',
  'http_server_requests_total',
  'http_server_request_duration_seconds_bucket',
  'http_server_request_duration_seconds_sum',
  'http_server_request_duration_seconds_count',
  'api_unhandled_errors_total',
  'api_auth_failures_total',
  'adverse_db_up',
  'adverse_db_query_duration_seconds',
  'adverse_outbox_oldest_pending_age_seconds',
  'adverse_dead_letter_total',
  'adverse_queue_up',
  'adverse_queue_waiting_jobs',
  'adverse_queue_oldest_waiting_age_seconds',
]);
const promqlKeywords = new Set(['sum', 'rate', 'clamp_min', 'histogram_quantile', 'min', 'max', 'by', 'le', 'job', 'status']);

for (const expr of expressions) {
  const withoutLabels = expr.replace(/\{[^}]*\}/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/"[^"]*"/g, ' ');
  for (const match of withoutLabels.matchAll(/\b([a-zA-Z_:][a-zA-Z0-9_:]*)\b/g)) {
    const token = match[1];
    if (promqlKeywords.has(token) || emittedMetrics.has(token)) continue;
    throw new Error(`Unknown metric "${token}" in expression: ${expr}`);
  }
}

console.log(`monitoring alerts verified: ${alertNames.length} alerts, ${emittedMetrics.size} allowed metrics`);
