import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppDataSource } from '@adverse/database';
import { HealthModule } from './modules/health/health.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { PortfolioModule } from './modules/portfolio/portfolio.module';
import { AssetModule } from './modules/asset/asset.module';
import { OpportunityModule } from './modules/opportunity/opportunity.module';
import { ProviderQuotaConfigModule } from './modules/provider-quota/provider-quota.module';
import { SignalModule } from './modules/signal/signal.module';
import { TopicModule } from './modules/topic/topic.module';
import { KeywordModule } from './modules/keyword/keyword.module';
import { KeywordClusterModule } from './modules/keyword-cluster/keyword-cluster.module';
import { IntelligenceModule } from './modules/intelligence/intelligence.module';
import { DomainModule } from './modules/domain/domain.module';
import { AuthModule } from './modules/auth/auth.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';
import { AssetFactoryModule } from './modules/asset-factory/asset-factory.module';
import { PublicSiteModule } from './modules/public-site/public-site.module';
import { AgentRegistryModule } from './modules/agent-registry/agent-registry.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { AgentMemoryModule } from './modules/agent-memory/agent-memory.module';
import { AgentOpsModule } from './modules/agent-ops/agent-ops.module';
import { MonetizationModule } from './modules/monetization/monetization.module';
import { SponsorshipModule } from './modules/sponsorship/sponsorship.module';
import { LeadsModule } from './modules/leads/leads.module';
import { FinanceModule } from './modules/finance/finance.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { TenantModule } from './modules/tenant/tenant.module';
import { BillingModule } from './modules/billing/billing.module';
import { BillingCatalogModule } from './modules/billing-catalog/billing-catalog.module';
import { DeveloperModule } from './modules/developer/developer.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { TenantRateLimitGuard } from './common/guards/tenant-rate-limit.guard';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { StandardListInterceptor } from './common/pagination/standard-list.interceptor';
import { getApiEnv } from './config/env';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: async () => {
        getApiEnv();
        return {
          ...(AppDataSource.options as object),
          autoLoadEntities: false,
        };
      },
    }),
    HealthModule,
    MetricsModule,
    AuthModule,
    WorkspaceModule,
    PortfolioModule,
    AssetModule,
    OpportunityModule,
    ProviderQuotaConfigModule,
    SignalModule,
    TopicModule,
    KeywordModule,
    KeywordClusterModule,
    IntelligenceModule,
    DomainModule,
    AssetFactoryModule,
    PublicSiteModule,
    AgentRegistryModule,
    WorkflowsModule,
    AgentMemoryModule,
    AgentOpsModule,
    MonetizationModule,
    SponsorshipModule,
    LeadsModule,
    FinanceModule,
    AnalyticsModule,
    TenantModule,
    BillingModule,
    BillingCatalogModule,
    DeveloperModule,
    ComplianceModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: TenantRateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: StandardListInterceptor },
  ],
})
export class AppModule {}
