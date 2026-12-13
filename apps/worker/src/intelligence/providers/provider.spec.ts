import assert from 'node:assert/strict';
import { getProvider, listProviders, validateSignalCollection } from './provider';

async function main() {
  const mock = getProvider('mock-search');
  assert.equal(mock.providerId, 'mock-search');
  const result = await mock.collectSignals({ workspaceId: 'ws-test', limit: 2, query: 'ai tools' });
  const valid = validateSignalCollection(result);
  assert.equal(valid.signals.length, 2);
  assert.ok(valid.signals.every((s) => s.signalType && s.observedAt));

  assert.ok(listProviders().includes('manual'));
  assert.throws(() => getProvider('does-not-exist'), /unknown intelligence provider/);
  assert.throws(() => validateSignalCollection({ providerId: 'x', signals: [{ title: 'x', signalType: 'bogus' as never, observedAt: 'nope' }] }), /invalid signalType/);
  console.log('provider spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
