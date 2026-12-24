import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecretResolver } from './secret-resolver';

const dir = mkdtempSync(join(tmpdir(), 'adverse-secrets-'));
try {
  const secretFile = join(dir, 'webhook.secret');
  writeFileSync(secretFile, '  file-secret-value\n');
  const resolver = createSecretResolver({
    env: { TEST_WEBHOOK_SECRET: '  env-secret-value  ' },
    providers: {
      vault: { resolve: (path) => (path === 'webhook/signing' ? 'vault-secret-value' : null) },
    },
  });
  assert.equal(resolver('env:TEST_WEBHOOK_SECRET'), 'env-secret-value');
  assert.equal(resolver(`file:${secretFile}`), 'file-secret-value');
  assert.equal(resolver('vault:webhook/signing'), 'vault-secret-value');
  assert.equal(resolver('env:LOWER_case'), null);
  assert.equal(resolver('env:TEST_WEBHOOK_SECRET; echo hi'), null);
  assert.equal(resolver('file:/etc/../etc/passwd'), null);
  assert.equal(resolver('file:/nonexistent/adverse-secret'), null);
  assert.equal(resolver('unknown:value'), null);
  assert.equal(resolver('no-scheme'), null);
  console.log('secret resolver spec: OK');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
