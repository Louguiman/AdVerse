import assert from 'node:assert/strict';
import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';
import { clearReadinessChecks, registerReadinessCheck } from './readiness';

async function main() {
  clearReadinessChecks();
  let checksRun = 0;
  registerReadinessCheck(async () => { checksRun += 1; });
  const controller = new HealthController({ query: async () => [{ ok: 1 }] } as never);
  assert.deepEqual(await controller.ready(), { status: 'ready', service: 'adverse-api' });
  assert.equal(checksRun, 1);

  registerReadinessCheck(async () => { throw new Error('redis unavailable'); });
  await assert.rejects(() => controller.ready(), ServiceUnavailableException);
  clearReadinessChecks();
  console.log('api readiness spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
