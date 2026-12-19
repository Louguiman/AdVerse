import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AnalyticsReportingController } from './analytics-reporting.controller';
import { AnalyticsReportingService } from './analytics-reporting.service';
import { AnalyticsIntelligenceController } from './analytics-intelligence.controller';
import { AnalyticsIntelligenceService } from './analytics-intelligence.service';

@Module({
  controllers: [AnalyticsController, AnalyticsReportingController, AnalyticsIntelligenceController],
  providers: [AnalyticsService, AnalyticsReportingService, AnalyticsIntelligenceService],
})
export class AnalyticsModule {}
