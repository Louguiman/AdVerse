import assert from 'node:assert/strict';
import { metricsRegistry, normalizeRequestPath } from './metrics.registry';

async function main() {
  metricsRegistry.reset();
  assert.equal(normalizeRequestPath('/api/v1/workspaces/123e4567-e89b-42d3-a456-426614174000?x=1'), '/api/v1/workspaces/:id');
  assert.equal(normalizeRequestPath('/api/v1/agents/42/messages'), '/api/v1/agents/:id/messages');

  metricsRegistry.recordRequest('GET', '/api/v1/health', 200, 12);
  metricsRegistry.recordRequest('GET', '/api/v1/health', 200, 140);
  metricsRegistry.recordRequest('POST', '/api/v1/auth/login', 500, 8);
  metricsRegistry.recordAuthFailure('invalid_credentials');
  metricsRegistry.recordAuthFailure('invalid_credentials');
  metricsRegistry.recordAuthFailure('invalid_refresh_token');

  const text = metricsRegistry.render();
  assert.match(text, /http_server_requests_total\{method="GET",path="\/api\/v1\/health",status="200"\} 2/);
  assert.match(text, /http_server_requests_total\{method="POST",path="\/api\/v1\/auth\/login",status="500"\} 1/);
  assert.match(text, /http_server_request_duration_seconds_bucket\{le="0\.025",method="GET",path="\/api\/v1\/health",status="200"\} 1/);
  assert.match(text, /http_server_request_duration_seconds_bucket\{le="0\.25",method="GET",path="\/api\/v1\/health",status="200"\} 2/);
  assert.match(text, /http_server_request_duration_seconds_bucket\{le="\+Inf",method="POST",path="\/api\/v1\/auth\/login",status="500"\} 1/);
  assert.match(text, /http_server_request_duration_seconds_count\{method="GET",path="\/api\/v1\/health",status="200"\} 2/);
  assert.match(text, /api_auth_failures_total\{reason="invalid_credentials"\} 2/);
  assert.match(text, /api_auth_failures_total\{reason="invalid_refresh_token"\} 1/);

  metricsRegistry.reset();
  assert.doesNotMatch(metricsRegistry.render(), /http_server_requests_total\{/);
  console.log('metrics spec: OK');
}

void main();
