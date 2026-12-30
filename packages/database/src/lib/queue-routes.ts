export const QUEUES = {
  events: 'adverse-events',
  signalCollection: 'signal-collection',
  keywordEnrichment: 'keyword-enrichment',
  competitorAnalysis: 'competitor-analysis',
  marketEstimation: 'market-estimation',
  opportunityScoring: 'opportunity-scoring',
  agentRuns: 'agent-runs',
  workflowRuns: 'workflow-runs',
  monetizationSync: 'monetization-sync',
  analyticsIngestion: 'analytics-ingestion',
} as const;

export function queueForEvent(eventType: string): string {
  if (eventType === 'signal.collect_requested') return QUEUES.signalCollection;
  if (eventType === 'keyword.enrich_requested') return QUEUES.keywordEnrichment;
  if (eventType === 'competitor.analyze_requested') return QUEUES.competitorAnalysis;
  if (eventType === 'market.estimate_requested') return QUEUES.marketEstimation;
  if (eventType === 'opportunity.evaluate_requested') return QUEUES.opportunityScoring;
  if (eventType === 'agent.run_requested') return QUEUES.agentRuns;
  if (eventType === 'workflow.run_requested') return QUEUES.workflowRuns;
  if (eventType.startsWith('monetization.')) return QUEUES.monetizationSync;
  if (eventType.startsWith('analytics.')) return QUEUES.analyticsIngestion;
  if (eventType.startsWith('tenant.')) return QUEUES.events;
  if (eventType.startsWith('billing.')) return QUEUES.events;
  if (eventType.startsWith('developer.')) return QUEUES.events;
  if (eventType.startsWith('compliance.')) return QUEUES.events;
  return QUEUES.events;
}
