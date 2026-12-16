import assert from 'node:assert/strict';
import { QUEUES, queueForEvent } from './routes';

assert.equal(queueForEvent('signal.collect_requested'), QUEUES.signalCollection);
assert.equal(queueForEvent('agent.run_requested'), QUEUES.agentRuns);
assert.equal(queueForEvent('workflow.run_requested'), QUEUES.workflowRuns);
assert.equal(queueForEvent('monetization.event_ingested'), QUEUES.monetizationSync);
assert.equal(queueForEvent('monetization.channel_status_changed'), QUEUES.monetizationSync);
assert.equal(queueForEvent('monetization.event_reprocessed'), QUEUES.monetizationSync);
assert.equal(queueForEvent('unknown.event'), QUEUES.events);

console.log('routes spec: OK');
