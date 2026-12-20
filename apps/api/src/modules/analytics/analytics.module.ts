import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AnalyticsReportingController } from './analytics-reporting.controller';
import { AnalyticsReportingService } from './analytics-reporting.service';
import { AnalyticsIntelligenceController } from './analytics-intelligence.controller';
import { AnalyticsIntelligenceService } from './analytics-intelligence.service';
import { AnalyticsExperimentationController } from './analytics-experimentation.controller';
import { AnalyticsExperimentationService } from './analytics-experimentation.service';

@Module({
  controllers: [AnalyticsController, AnalyticsReportingController, AnalyticsIntelligenceController, AnalyticsExperimentationController],
  providers: [AnalyticsService, AnalyticsReportingService, AnalyticsIntelligenceService, AnalyticsExperimentationService],
})
export class AnalyticsModule {}
