import 'reflect-metadata';
import assert from 'node:assert/strict';
import { developerApiMeta, developerOpenApiDocument } from './openapi';

const doc = developerOpenApiDocument as unknown as {
  openapi: string;
  servers: Array<{ url: string }>;
  security: Array<Record<string, string[]>>;
  components: {
    parameters: Record<string, unknown>;
    headers: Record<string, unknown>;
    securitySchemes: Record<string, unknown>;
  };
  paths: Record<string, Record<string, {
    security?: Array<Record<string, string[]>>;
    parameters?: Array<{ $ref?: string; name?: string }>;
    responses: Record<string, unknown>;
  }>>;
};

assert.equal(doc.openapi, '3.1.0');
assert.equal(developerApiMeta.basePath, '/api/v1');
assert.deepEqual(doc.servers, [{ url: '/api/v1' }]);
assert.deepEqual(doc.security, [{ bearerAuth: [] }, { apiKeyAuth: [] }]);
for (const key of ['IdempotencyKey', 'Limit', 'Offset', 'Sort', 'Order']) {
  assert.ok(doc.components.parameters[key], `Missing parameter ${key}`);
}
for (const key of ['X-Total-Count', 'X-Limit', 'X-Offset', 'X-Has-More', 'X-Next-Offset']) {
  assert.ok(doc.components.headers[key], `Missing header ${key}`);
}
assert.ok(doc.components.securitySchemes.bearerAuth);
assert.ok(doc.components.securitySchemes.apiKeyAuth);

const metadataPaths = new Set(['/developer/meta', '/developer/openapi']);
for (const [path, operations] of Object.entries(doc.paths)) {
  for (const [method, operation] of Object.entries(operations)) {
    assert.ok(operation.security && operation.security.length > 0, `${method.toUpperCase()} ${path} missing security`);
    if (method !== 'get' || metadataPaths.has(path)) continue;
    const refs = (operation.parameters ?? []).map((parameter) => parameter.$ref);
    for (const name of ['Limit', 'Offset', 'Sort', 'Order']) {
      assert.ok(refs.includes(`#/components/parameters/${name}`), `GET ${path} missing ${name}`);
    }
    assert.ok(operation.responses['200'], `GET ${path} missing 200 response`);
  }
}

for (const [path, operations] of Object.entries(doc.paths)) {
  if (!operations.post) continue;
  const refs = (operations.post.parameters ?? []).map((parameter) => parameter.$ref);
  assert.ok(refs.includes('#/components/parameters/IdempotencyKey'), `POST ${path} missing IdempotencyKey`);
}

console.log('developer openapi spec: OK');
