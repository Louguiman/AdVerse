import { BillingCatalog } from './entities/billing-catalog/billing-catalog.entity';
import { BillingPlan } from './entities/billing-catalog/billing-plan.entity';
import { BillingPrice } from './entities/billing-catalog/billing-price.entity';
import { BillingSubscription } from './entities/billing-catalog/billing-subscription.entity';
import { BillingEntitlement } from './entities/billing-catalog/billing-entitlement.entity';
import { BillingUsageRecord } from './entities/billing-catalog/billing-usage-record.entity';
import { BillingRefund } from './entities/billing-catalog/billing-refund.entity';
import { BillingEvent } from './entities/billing-catalog/billing-event.entity';
import { BillingMarketplaceProviderFlow } from './entities/billing-catalog/billing-marketplace-provider-flow.entity';
import { SponsorshipAdvertiser } from './entities/sponsorship/sponsorship-advertiser.entity';
import { SponsorshipCampaign } from './entities/sponsorship/sponsorship-campaign.entity';
import { SponsorshipPlacement } from './entities/sponsorship/sponsorship-placement.entity';
import { SponsorshipCreative } from './entities/sponsorship/sponsorship-creative.entity';
import { SponsorshipDelivery } from './entities/sponsorship/sponsorship-delivery.entity';
import { SponsorshipInvoice } from './entities/sponsorship/sponsorship-invoice.entity';
import { LeadRecipient } from './entities/leads/lead-recipient.entity';
import { LeadEvent } from './entities/leads/lead-event.entity';
import { LeadDispute } from './entities/leads/lead-dispute.entity';
import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { SnakeCaseNamingStrategy } from './naming/snake-case.strategy';
import { User } from './entities/user.entity';
import { AuthIdentity } from './entities/auth-identity.entity';
import { AuthSession } from './entities/auth-session.entity';
import { Workspace } from './entities/workspace.entity';
import { WorkspaceRole } from './entities/workspace-role.entity';
import { WorkspaceMember } from './entities/workspace-member.entity';
import { Portfolio } from './entities/portfolio.entity';
import { Asset } from './entities/asset.entity';
import { Domain } from './entities/domain.entity';
import { AssetConfig } from './entities/asset-config.entity';
import { Deployment } from './entities/deployment.entity';
import { AssetTheme } from './entities/asset-theme.entity';
import { AssetPage } from './entities/asset-page.entity';
import { AssetPublication } from './entities/asset-publication.entity';
import { AssetTemplate } from './entities/asset-factory/asset-template.entity';
import { AssetCapability } from './entities/asset-factory/asset-capability.entity';
import { AssetContentItem } from './entities/asset-factory/asset-content-item.entity';
import { AssetMediaAsset } from './entities/asset-factory/asset-media-asset.entity';
import { AssetSeoRecord } from './entities/asset-factory/asset-seo-record.entity';
import { AssetQualityCheck } from './entities/asset-factory/asset-quality-check.entity';
import { AssetBuild } from './entities/asset-factory/asset-build.entity';
import { Integration } from './entities/integration.entity';
import { AuditLog } from './entities/audit-log.entity';
import { OutboxEvent } from './entities/outbox-event.entity';
import { SignalSource } from './entities/opportunity/signal-source.entity';
import { Signal } from './entities/opportunity/signal.entity';
import { Topic } from './entities/opportunity/topic.entity';
import { Keyword } from './entities/opportunity/keyword.entity';
import { KeywordMetric } from './entities/opportunity/keyword-metric.entity';
import { KeywordCluster } from './entities/opportunity/keyword-cluster.entity';
import { KeywordClusterItem } from './entities/opportunity/keyword-cluster-item.entity';
import { Opportunity } from './entities/opportunity/opportunity.entity';
import { OpportunityScore } from './entities/opportunity/opportunity-score.entity';
import { OpportunityEvidence } from './entities/opportunity/opportunity-evidence.entity';
import { CompetitorObservation } from './entities/opportunity/competitor-observation.entity';
import { OpportunityReview } from './entities/opportunity/opportunity-review.entity';
import { OpportunitySignal } from './entities/opportunity/opportunity-signal.entity';
import { MarketEstimate } from './entities/opportunity/market-estimate.entity';
import { LaunchProposal } from './entities/opportunity/launch-proposal.entity';
import { OpportunityScoringConfig } from './entities/opportunity/opportunity-scoring-config.entity';
import { ProviderQuotaConfig } from './entities/provider/provider-quota-config.entity';
import { BusinessIdempotencyKey } from './entities/idempotency/business-idempotency-key.entity';
import { MonetizationProvider } from './entities/monetization/monetization-provider.entity';
import { MonetizationScoringConfig } from './entities/monetization/monetization-scoring-config.entity';
import { IntelligenceJob } from './entities/opportunity/intelligence-job.entity';
import { AgentDefinition } from './entities/agent/agent-definition.entity';
import { AgentVersion } from './entities/agent/agent-version.entity';
import { AgentPrompt } from './entities/agent/agent-prompt.entity';
import { AgentToolDefinition } from './entities/agent/agent-tool-definition.entity';
import { AgentModelPolicy } from './entities/agent/agent-model-policy.entity';
import { AgentEvaluation } from './entities/agent/agent-evaluation.entity';
import { AgentRun } from './entities/agent/agent-run.entity';
import { AgentRunStep } from './entities/agent/agent-run-step.entity';
import { AgentRunMessage } from './entities/agent/agent-run-message.entity';
import { AgentRunEvidence } from './entities/agent/agent-run-evidence.entity';
import { AgentRunUsage } from './entities/agent/agent-run-usage.entity';
import { AgentToolCall } from './entities/agent/agent-tool-call.entity';
import { AgentApproval } from './entities/agent/agent-approval.entity';
import { AgentApprovalEvent } from './entities/agent/agent-approval-event.entity';
import { WorkflowDefinition } from './entities/agent/workflow-definition.entity';
import { WorkflowRun } from './entities/agent/workflow-run.entity';
import { WorkflowCheckpoint } from './entities/agent/workflow-checkpoint.entity';
import { AgentMemoryItem } from './entities/agent/agent-memory-item.entity';
import { AgentMemoryVersion } from './entities/agent/agent-memory-version.entity';
import { AgentMemoryEmbedding } from './entities/agent/agent-memory-embedding.entity';
import { AgentMemorySource } from './entities/agent/agent-memory-source.entity';
import { AgentMemoryAccessLog } from './entities/agent/agent-memory-access-log.entity';
import { AgentOpsPolicy } from './entities/agent/agent-ops-policy.entity';

import { MonetizationChannel } from './entities/monetization/monetization-channel.entity';
import { MonetizationProfile } from './entities/monetization/monetization-profile.entity';
import { MonetizationProviderAccount } from './entities/monetization/monetization-provider-account.entity';
import { MonetizationChannelConfiguration } from './entities/monetization/monetization-channel-configuration.entity';
import { MonetizationAssessment } from './entities/monetization/monetization-assessment.entity';
import { MonetizationEvent } from './entities/monetization/monetization-event.entity';
import { MonetizationPlacement } from './entities/monetization/monetization-placement.entity';
import { MonetizationSyncRun } from './entities/monetization/monetization-sync-run.entity';
import { MonetizationPolicyDecision } from './entities/monetization/monetization-policy-decision.entity';
import { MonetizationAttribution } from './entities/monetization/monetization-attribution.entity';
import { AffiliateProgram } from './entities/monetization/affiliate-program.entity';
import { AffiliateAccount } from './entities/monetization/affiliate-account.entity';
import { AffiliateCampaign } from './entities/monetization/affiliate-campaign.entity';
import { AffiliateLink } from './entities/monetization/affiliate-link.entity';
import { AffiliateClick } from './entities/monetization/affiliate-click.entity';
import { AffiliateConversion } from './entities/monetization/affiliate-conversion.entity';
import { AffiliateCommission } from './entities/monetization/affiliate-commission.entity';
import { AffiliatePayout } from './entities/monetization/affiliate-payout.entity';
import { FinanceAccount } from './entities/monetization/finance-account.entity';
import { FinanceTransaction } from './entities/monetization/finance-transaction.entity';
import { FinanceEntry } from './entities/monetization/finance-entry.entity';
import { FinanceRecognitionEvent } from './entities/monetization/finance-recognition-event.entity';
import { FinanceCostAllocation } from './entities/monetization/finance-cost-allocation.entity';

import { AnalyticsMetricDefinition } from './entities/analytics/analytics-metric-definition.entity';
import { AnalyticsSource } from './entities/analytics/analytics-source.entity';
import { AnalyticsConnection } from './entities/analytics/analytics-connection.entity';
import { AnalyticsStream } from './entities/analytics/analytics-stream.entity';
import { AnalyticsSchema } from './entities/analytics/analytics-schema.entity';
import { AnalyticsEventEnvelope } from './entities/analytics/analytics-event-envelope.entity';
import { AnalyticsIngestionJob } from './entities/analytics/analytics-ingestion-job.entity';
import { AnalyticsIngestionError } from './entities/analytics/analytics-ingestion-error.entity';
import { AnalyticsCollectorRateLimit } from './entities/analytics/analytics-collector-rate-limit.entity';
import { AnalyticsAggregate } from './entities/analytics/analytics-aggregate.entity';
import { AnalyticsReportSnapshot } from './entities/analytics/analytics-report-snapshot.entity';
import { AnalyticsExternalReportRun } from './entities/analytics/analytics-external-report-run.entity';
import { AssetPerformanceScore } from './entities/analytics/asset-performance-score.entity';
import { AnalyticsInsight } from './entities/analytics/analytics-insight.entity';
import { AnalyticsInvestigation } from './entities/analytics/analytics-investigation.entity';
import { AnalyticsForecast } from './entities/analytics/analytics-forecast.entity';
import { AnalyticsExperiment } from './entities/analytics/analytics-experiment.entity';
import { AnalyticsExperimentVariant } from './entities/analytics/analytics-experiment-variant.entity';
import { AnalyticsExperimentEvent } from './entities/analytics/analytics-experiment-event.entity';
import { AnalyticsRecommendation } from './entities/analytics/analytics-recommendation.entity';
import { AnalyticsRecommendationApproval } from './entities/analytics/analytics-recommendation-approval.entity';
import { AnalyticsRecommendationExecution } from './entities/analytics/analytics-recommendation-execution.entity';
import { Organization } from './entities/tenant/organization.entity';
import { OrganizationMember } from './entities/tenant/organization-member.entity';
import { TenantPlan } from './entities/tenant/tenant-plan.entity';
import { PlanEntitlement } from './entities/tenant/plan-entitlement.entity';
import { WorkspaceInvitation } from './entities/tenant/workspace-invitation.entity';
import { WorkspaceSubscription } from './entities/tenant/workspace-subscription.entity';
import { WorkspaceFeatureFlag } from './entities/tenant/workspace-feature-flag.entity';
import { WorkspaceQuotaCounter } from './entities/tenant/workspace-quota-counter.entity';
import { SupportTicket } from './entities/tenant/support-ticket.entity';
import { SupportTicketMessage } from './entities/tenant/support-ticket-message.entity';
import { BillingAccount } from './entities/tenant/billing-account.entity';
import { BillingInvoice } from './entities/tenant/billing-invoice.entity';
import { BillingInvoiceLine } from './entities/tenant/billing-invoice-line.entity';
import { BillingPaymentAttempt } from './entities/tenant/billing-payment-attempt.entity';
import { BillingDunningState } from './entities/tenant/billing-dunning-state.entity';
import { ApiKey } from './entities/tenant/api-key.entity';
import { WebhookEndpoint } from './entities/tenant/webhook-endpoint.entity';
import { WebhookDelivery } from './entities/tenant/webhook-delivery.entity';
import { RetentionPolicy } from './entities/compliance/retention-policy.entity';
import { DataExportRequest } from './entities/compliance/data-export-request.entity';
import { DataDeletionRequest } from './entities/compliance/data-deletion-request.entity';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required');
}

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: [
    User,
    AuthIdentity,
    AuthSession,
    Workspace,
    WorkspaceRole,
    WorkspaceMember,
    Portfolio,
    Asset,
    Domain,
    AssetConfig,
    Deployment,
    AssetTheme,
    AssetPage,
    AssetPublication,
    AssetTemplate,
    AssetCapability,
    AssetContentItem,
    AssetMediaAsset,
    AssetSeoRecord,
    AssetQualityCheck,
    AssetBuild,
    Integration,
    AuditLog,
    OutboxEvent,
    SignalSource,
    Signal,
    Topic,
    Keyword,
    KeywordMetric,
    KeywordCluster,
    KeywordClusterItem,
    Opportunity,
    OpportunityScore,
    OpportunityEvidence,
    CompetitorObservation,
    OpportunityReview,
    OpportunitySignal,
    MarketEstimate,
    LaunchProposal,
    OpportunityScoringConfig,
    ProviderQuotaConfig,
    BusinessIdempotencyKey,
    MonetizationProvider,
    MonetizationScoringConfig,
    IntelligenceJob,
    AgentDefinition,
    AgentVersion,
    AgentPrompt,
    AgentToolDefinition,
    AgentModelPolicy,
    AgentEvaluation,
    AgentRun,
    AgentRunStep,
    AgentRunMessage,
    AgentRunEvidence,
    AgentRunUsage,
    AgentToolCall,
    AgentApproval,
    AgentApprovalEvent,
    WorkflowDefinition,
    WorkflowRun,
    WorkflowCheckpoint,
    AgentMemoryItem,
    AgentMemoryVersion,
    AgentMemoryEmbedding,
    AgentMemorySource,
    AgentMemoryAccessLog,
    AgentOpsPolicy,
    MonetizationChannel,
    MonetizationProfile,
    MonetizationProviderAccount,
    MonetizationChannelConfiguration,
    MonetizationAssessment,
    MonetizationEvent,
    MonetizationPlacement,
    MonetizationSyncRun,
    MonetizationPolicyDecision,
    MonetizationAttribution,
    AffiliateProgram,
    AffiliateAccount,
    AffiliateCampaign,
    AffiliateLink,
    AffiliateClick,
    AffiliateConversion,
    AffiliateCommission,
    AffiliatePayout,
    FinanceAccount,
    FinanceTransaction,
    FinanceEntry,
    FinanceRecognitionEvent,
    FinanceCostAllocation,
    AnalyticsMetricDefinition,
    AnalyticsSource,
    AnalyticsConnection,
    AnalyticsStream,
    AnalyticsSchema,
    AnalyticsEventEnvelope,
    AnalyticsIngestionJob,
    AnalyticsIngestionError,
    AnalyticsCollectorRateLimit,
    AnalyticsAggregate,
    AnalyticsReportSnapshot,
    AnalyticsExternalReportRun,
    AssetPerformanceScore,
    AnalyticsInsight,
    AnalyticsInvestigation,
    AnalyticsForecast,
    AnalyticsExperiment,
    AnalyticsExperimentVariant,
    AnalyticsExperimentEvent,
    AnalyticsRecommendation,
    AnalyticsRecommendationApproval,
    AnalyticsRecommendationExecution,
    Organization,
    OrganizationMember,
    TenantPlan,
    PlanEntitlement,
    WorkspaceInvitation,
    WorkspaceSubscription,
    WorkspaceFeatureFlag,
    WorkspaceQuotaCounter,
    SupportTicket,
    SupportTicketMessage,
    BillingAccount,
    BillingInvoice,
    BillingInvoiceLine,
    BillingPaymentAttempt,
    BillingDunningState,
    ApiKey,
    WebhookEndpoint,
    WebhookDelivery,
    RetentionPolicy,
    DataExportRequest,
    DataDeletionRequest,
    SponsorshipAdvertiser,
    SponsorshipCampaign,
    SponsorshipPlacement,
    SponsorshipCreative,
    SponsorshipDelivery,
    SponsorshipInvoice,
    LeadRecipient,
    LeadEvent,
    LeadDispute,

    BillingCatalog,
    BillingPlan,
    BillingPrice,
    BillingSubscription,
    BillingEntitlement,
    BillingUsageRecord,
    BillingRefund,
    BillingEvent,
    BillingMarketplaceProviderFlow,
  ],
  migrations: ['src/migrations/*.ts'],
  migrationsTableName: 'typeorm_migrations',
  namingStrategy: new SnakeCaseNamingStrategy(),
  synchronize: false,
  migrationsRun: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  extra: {
    max: Number(process.env.DB_POOL_MAX ?? 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  },
});







