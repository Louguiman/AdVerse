import assert from 'node:assert/strict';
import { getProvider, listProviders, registerProvider, validateSignalCollection } from './provider';
import type { IntelligenceProvider } from './provider';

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

  // registration contract
  assert.throws(() => registerProvider('Bad Id!', () => mock), /invalid provider id/);
  const custom: IntelligenceProvider = {
    providerId: 'custom-test',
    capabilities: ['collectSignals'],
    async collectSignals(input) {
      return {
        providerId: 'custom-test',
        signals: [{ title: `q:${input.query ?? ''}`, signalType: 'keyword', observedAt: new Date().toISOString() }],
      };
    },
  };
  registerProvider('custom-test', () => custom);
  assert.ok(listProviders().includes('custom-test'));
  const selected = getProvider('CUSTOM-TEST');
  assert.equal(selected.providerId, 'custom-test');
  const customResult = validateSignalCollection(await selected.collectSignals({ workspaceId: 'ws-test', query: 'x' }));
  assert.equal(customResult.signals[0].title, 'q:x');

  // result validation
  assert.throws(() => validateSignalCollection({ providerId: 'x' } as never), /invalid provider result/);
  assert.throws(
    () => validateSignalCollection({ providerId: 'x', signals: [{ title: '', signalType: 'keyword', observedAt: new Date().toISOString() }] } as never),
    /title required/,
  );
  assert.throws(
    () => validateSignalCollection({ providerId: 'x', signals: [{ title: 't', signalType: 'keyword', observedAt: 'not-a-date' }] } as never),
    /observedAt must be ISO timestamp/,
  );
  console.log('provider spec: OK');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
