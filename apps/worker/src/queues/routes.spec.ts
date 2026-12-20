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

const analyticsEventTypes = [
  'analytics.metric_definition_created',
  'analytics.metric_definition_activated',
  'analytics.source_created',
  'analytics.source_status_changed',
  'analytics.connection_created',
  'analytics.stream_created',
  'analytics.stream_status_changed',
  'analytics.schema_created',
  'analytics.schema_activated',
  'analytics.ingestion_requested',
  'analytics.ingestion_completed',
  'analytics.event_received',
  'analytics.event_processed',
  'analytics.external_report_requested',
  'analytics.external_report_completed',
  'analytics.asset_score_refreshed',
  'analytics.insight_detected',
  'analytics.insight_status_changed',
  'analytics.investigation_created',
  'analytics.investigation_updated',
  'analytics.forecast_generated',
  'analytics.forecast_outcome_recorded',
  'analytics.experiment_created',
  'analytics.experiment_status_changed',
  'analytics.experiment_event_recorded',
  'analytics.recommendation_proposed',
  'analytics.recommendation_decided',
  'analytics.recommendation_execution_requested',
  'analytics.recommendation_execution_completed',
  'analytics.recommendation_outcome_recorded',
];
for (const eventType of analyticsEventTypes) assert.equal(queueForEvent(eventType), QUEUES.analyticsIngestion);

const tenantEventTypes = [
  'tenant.workspace.created',
  'tenant.invitation.accepted',
  'tenant.subscription.changed',
  'tenant.support_ticket.created',
  'tenant.support_ticket.message_added',
  'tenant.support_ticket.status_changed',
];
for (const eventType of tenantEventTypes) assert.equal(queueForEvent(eventType), QUEUES.events);

const billingEventTypes = [
  'billing.invoice.finalized',
  'billing.invoice.paid',
  'billing.invoice.voided',
  'billing.payment.failed',
  'billing.dunning.retry_scheduled',
  'billing.dunning.exhausted',
];
for (const eventType of billingEventTypes) assert.equal(queueForEvent(eventType), QUEUES.events);

const developerEventTypes = ['developer.api_key.created', 'developer.api_key.revoked', 'developer.webhook.delivery_requested'];
for (const eventType of developerEventTypes) assert.equal(queueForEvent(eventType), QUEUES.events);
assert.equal(queueForEvent('compliance.export_requested'), QUEUES.events);
assert.equal(queueForEvent('compliance.deletion_approved'), QUEUES.events);
assert.equal(queueForEvent('unknown.event'), QUEUES.events);

console.log('routes spec: OK');
