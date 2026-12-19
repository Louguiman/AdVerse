import assert from 'node:assert/strict';
import { QUEUES, queueForEvent } from './routes';

assert.equal(queueForEvent('signal.collect_requested'), QUEUES.signalCollection);
assert.equal(queueForEvent('agent.run_requested'), QUEUES.agentRuns);
assert.equal(queueForEvent('workflow.run_requested'), QUEUES.workflowRuns);

const monetizationEventTypes = [
  'monetization.event_ingested',
  'monetization.event_reprocessed',
  'monetization.sync_requested',
  'monetization.policy_decision_recorded',
  'monetization.attribution_requested',
  'monetization.attribution_recorded',
  'monetization.posting_requested',
  'monetization.posting_completed',
  'monetization.reconciliation_requested',
  'monetization.channel_status_changed',
  'monetization.channel_config_versioned',
  'monetization.placement_created',
  'monetization.placement_updated',
  'monetization.assessment_created',
  'monetization.assessment_reviewed',
  'monetization.affiliate.program_created',
  'monetization.affiliate.account_created',
  'monetization.affiliate.campaign_created',
  'monetization.affiliate.link_created',
  'monetization.affiliate.click_captured',
  'monetization.affiliate.conversion_received',
  'monetization.affiliate.conversion_recorded',
  'monetization.affiliate.payout_reported',
  'monetization.affiliate.payout_recorded',
  'monetization.affiliate.commission_status_requested',
  'monetization.affiliate.commission_status_changed',
];
for (const eventType of monetizationEventTypes) assert.equal(queueForEvent(eventType), QUEUES.monetizationSync);
assert.equal(queueForEvent('unknown.event'), QUEUES.events);

console.log('routes spec: OK');
