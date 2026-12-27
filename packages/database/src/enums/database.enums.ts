export enum UserStatus {
  ACTIVE = 'active',
  INVITED = 'invited',
  SUSPENDED = 'suspended',
  DELETED = 'deleted',
}

export enum WorkspaceStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  ARCHIVED = 'archived',
}

export enum WorkspaceType {
  INTERNAL = 'internal',
  CLIENT = 'client',
}

export enum MemberStatus {
  ACTIVE = 'active',
  INVITED = 'invited',
  SUSPENDED = 'suspended',
}

export enum PortfolioStatus {
  ACTIVE = 'active',
  ARCHIVED = 'archived',
}

export enum AssetType {
  BLOG = 'blog',
  MAGAZINE = 'magazine',
  DIRECTORY = 'directory',
  TOOL = 'tool',
  PORTAL = 'portal',
  MARKETPLACE = 'marketplace',
  KNOWLEDGE_BASE = 'knowledge_base',
}

export enum AssetStatus {
  DRAFT = 'draft',
  CONFIGURING = 'configuring',
  ACTIVE = 'active',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum AssetFactoryStatus {
  DRAFT = 'draft',
  CONFIGURING = 'configuring',
  QUALITY_CHECKED = 'quality_checked',
  READY_TO_PUBLISH = 'ready_to_publish',
  PUBLISHED = 'published',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum DomainType {
  PRIMARY = 'primary',
  REDIRECT = 'redirect',
  ALIAS = 'alias',
}

export enum VerificationStatus {
  PENDING = 'pending',
  VERIFIED = 'verified',
  FAILED = 'failed',
}

export enum SslStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  FAILED = 'failed',
  EXPIRED = 'expired',
}

export enum DeploymentEnvironment {
  PREVIEW = 'preview',
  STAGING = 'staging',
  PRODUCTION = 'production',
}

export enum DeploymentStatus {
  QUEUED = 'queued',
  BUILDING = 'building',
  DEPLOYING = 'deploying',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export enum IntegrationStatus {
  PENDING = 'pending',
  CONNECTED = 'connected',
  ERROR = 'error',
  DISCONNECTED = 'disconnected',
}

export enum OpportunityStatus {
  DISCOVERED = 'discovered',
  ENRICHING = 'enriching',
  ENRICHED = 'enriched',
  EVALUATED = 'evaluated',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  LAUNCH_PROPOSED = 'launch_proposed',
  PLANNED = 'planned',
  LAUNCHED = 'launched',
  DEPLOYED = 'deployed',
  MONITORING = 'monitoring',
  MONITORED = 'monitored',
  ARCHIVED = 'archived',
}

export enum SignalType {
  SEARCH_TREND = 'search_trend',
  KEYWORD = 'keyword',
  SOCIAL = 'social',
  FORUM = 'forum',
  NEWS = 'news',
  PRODUCT_LAUNCH = 'product_launch',
  DATASET = 'dataset',
  COMPETITOR = 'competitor',
}

export enum SearchIntent {
  INFORMATIONAL = 'informational',
  COMMERCIAL = 'commercial',
  TRANSACTIONAL = 'transactional',
  NAVIGATIONAL = 'navigational',
}

export enum AgentDefinitionStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  DEPRECATED = 'deprecated',
  ARCHIVED = 'archived',
}

export enum AgentVersionStatus {
  DRAFT = 'draft',
  VALIDATED = 'validated',
  ACTIVE = 'active',
  DEPRECATED = 'deprecated',
}

export enum AgentPromptStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  ARCHIVED = 'archived',
}

export enum AgentToolRiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum AgentResourceStatus {
  ACTIVE = 'active',
  DISABLED = 'disabled',
  ARCHIVED = 'archived',
}

export enum AgentEvaluationStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  PASSED = 'passed',
  FAILED = 'failed',
  ERROR = 'error',
}

export enum AgentRunStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  AWAITING_APPROVAL = 'awaiting_approval',
}

export enum AgentRunStepStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  SKIPPED = 'skipped',
}

export enum AgentMessageRole {
  SYSTEM = 'system',
  USER = 'user',
  ASSISTANT = 'assistant',
  TOOL = 'tool',
}


export enum MonetizationChannelKind {
  ADS = 'ads',
  AFFILIATE = 'affiliate',
  SPONSORSHIP = 'sponsorship',
  LEADGEN = 'leadgen',
  BILLING = 'billing',
  MARKETPLACE = 'marketplace',
}

export enum MonetizationChannelStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum MonetizationProviderAccountStatus {
  PENDING = 'pending',
  CONNECTED = 'connected',
  ERROR = 'error',
  DISABLED = 'disabled',
}

export enum MonetizationAssessmentStatus {
  DRAFT = 'draft',
  RECOMMENDED = 'recommended',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export enum MonetizationEventStatus {
  RECEIVED = 'received',
  NORMALIZED = 'normalized',
  IGNORED = 'ignored',
  FAILED = 'failed',
}

export enum MonetizationSyncRunStatus {
  REQUESTED = 'requested',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum MonetizationPolicyDecisionStatus {
  UNKNOWN = 'unknown',
  ELIGIBLE = 'eligible',
  REVIEW = 'review',
  BLOCKED = 'blocked',
}

export enum MonetizationPlacementPolicyStatus {
  UNKNOWN = 'unknown',
  ELIGIBLE = 'eligible',
  REVIEW = 'review',
  BLOCKED = 'blocked',
}

export enum MonetizationAttributionStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  POSTED = 'posted',
  REJECTED = 'rejected',
}

export enum AffiliateSettlementStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REVERSED = 'reversed',
  PAID = 'paid',
}

export enum FinanceAccountType {
  ASSET = 'asset',
  LIABILITY = 'liability',
  EQUITY = 'equity',
  REVENUE = 'revenue',
  EXPENSE = 'expense',
}

export enum FinanceTransactionStatus {
  DRAFT = 'draft',
  POSTED = 'posted',
}

export enum FinanceEntrySide {
  DEBIT = 'debit',
  CREDIT = 'credit',
}

export enum FinanceRecognitionStatus {
  ESTIMATED = 'estimated',
  CONFIRMED = 'confirmed',
  APPROVED = 'approved',
  PAYABLE = 'payable',
  PAID = 'paid',
  CASH_RECEIVED = 'cash_received',
}

export enum FinanceCostAllocationStatus {
  DRAFT = 'draft',
  APPROVED = 'approved',
}

export enum AnalyticsMetricStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  DEPRECATED = 'deprecated',
}

export enum AnalyticsMetricValueType {
  NUMBER = 'number',
  CURRENCY = 'currency',
  PERCENTAGE = 'percentage',
  DURATION = 'duration',
}

export enum AnalyticsSourceKind {
  WEB = 'web',
  SDK = 'sdk',
  IMPORT = 'import',
  INTEGRATION = 'integration',
  MANUAL = 'manual',
}

export enum AnalyticsSourceStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum AnalyticsStreamStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  ARCHIVED = 'archived',
}

export enum AnalyticsSchemaStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  DEPRECATED = 'deprecated',
}

export enum AnalyticsEventStatus {
  RECEIVED = 'received',
  VALIDATED = 'validated',
  REJECTED = 'rejected',
  PROCESSED = 'processed',
}

export enum AnalyticsIngestionJobStatus {
  REQUESTED = 'requested',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum AnalyticsFeedKind {
  AUDIENCE = 'audience',
  ACQUISITION = 'acquisition',
  SEARCH = 'search',
  CONTENT = 'content',
  REVENUE = 'revenue',
  FINANCIAL = 'financial',
  OPS = 'ops',
}

export enum AnalyticsReportScope {
  ASSET = 'asset',
  PORTFOLIO = 'portfolio',
}

export enum AnalyticsReportSnapshotStatus {
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum AnalyticsExternalReportRunStatus {
  REQUESTED = 'requested',
  RUNNING = 'running',
  ADAPTER_PENDING = 'adapter_pending',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum AssetPerformanceLifecycle {
  DISCOVER = 'discover',
  BUILD = 'build',
  GROW = 'grow',
  MATURE = 'mature',
  REFRESH = 'refresh',
  DECLINE = 'decline',
}

export enum AnalyticsScoreStatus {
  ACTIVE = 'active',
  STALE = 'stale',
}

export enum AnalyticsInsightKind {
  ANOMALY = 'anomaly',
  REFRESH_CANDIDATE = 'refresh_candidate',
  LIFECYCLE_CHANGE = 'lifecycle_change',
  FORECAST = 'forecast',
}

export enum AnalyticsInsightStatus {
  OPEN = 'open',
  INVESTIGATING = 'investigating',
  RESOLVED = 'resolved',
  DISMISSED = 'dismissed',
}

export enum AnalyticsForecastScenario {
  CONSERVATIVE = 'conservative',
  BASE = 'base',
  OPTIMISTIC = 'optimistic',
}

export enum AnalyticsForecastStatus {
  ACTIVE = 'active',
  OUTCOME_RECORDED = 'outcome_recorded',
}

export enum ExperimentStatus {
  DRAFT = 'draft',
  RUNNING = 'running',
  PAUSED = 'paused',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export enum ExperimentEventType {
  EXPOSURE = 'exposure',
  CONVERSION = 'conversion',
  GUARDRAIL = 'guardrail',
}

export enum RecommendationStatus {
  PROPOSED = 'proposed',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  EXECUTED = 'executed',
  DISMISSED = 'dismissed',
}

export enum RecommendationActionType {
  CONTENT_UPDATE = 'content_update',
  REFRESH_TRIGGER = 'refresh_trigger',
  CHANNEL_ALLOCATION = 'channel_allocation',
  PRICING_UPDATE = 'pricing_update',
  CUSTOM = 'custom',
}

export enum RecommendationExecutionStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum RecommendationApprovalDecision {
  APPROVE = 'approve',
  REJECT = 'reject',
}

export enum OrganizationStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  ARCHIVED = 'archived',
}

export enum OrganizationRole {
  OWNER = 'owner',
  ADMIN = 'admin',
  MEMBER = 'member',
}

export enum WorkspaceInvitationStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  REVOKED = 'revoked',
  EXPIRED = 'expired',
}

export enum TenantPlanStatus {
  ACTIVE = 'active',
  DEPRECATED = 'deprecated',
  ARCHIVED = 'archived',
}

export enum WorkspaceSubscriptionStatus {
  TRIALING = 'trialing',
  ACTIVE = 'active',
  CANCELED = 'canceled',
}

export enum SupportTicketStatus {
  OPEN = 'open',
  PENDING = 'pending',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
}

export enum SupportTicketPriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
  URGENT = 'urgent',
}

export enum BillingAccountStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  CLOSED = 'closed',
}

export enum BillingInvoiceStatus {
  DRAFT = 'draft',
  OPEN = 'open',
  PAID = 'paid',
  VOID = 'void',
  UNCOLLECTIBLE = 'uncollectible',
}

export enum BillingPaymentStatus {
  PENDING = 'pending',
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
}

export enum BillingDunningStatus {
  RETRYING = 'retrying',
  EXHAUSTED = 'exhausted',
  RESOLVED = 'resolved',
}


export enum ApiKeyStatus {
  ACTIVE = 'active',
  REVOKED = 'revoked',
}


export enum WebhookEndpointStatus {
  ACTIVE = 'active',
  DISABLED = 'disabled',
}

export enum WebhookDeliveryStatus {
  PENDING = 'pending',
  SUCCEEDED = 'succeeded',
  DEAD_LETTER = 'dead_letter',
}


export enum RetentionAction {
  DELETE = 'delete',
  ANONYMIZE = 'anonymize',
}

export enum RetentionPolicyStatus {
  ACTIVE = 'active',
  DISABLED = 'disabled',
}


export enum DataExportStatus {
  REQUESTED = 'requested',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}


export enum DataDeletionStatus {
  REQUESTED = 'requested',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
}
