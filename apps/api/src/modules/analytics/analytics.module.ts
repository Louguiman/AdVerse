import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AnalyticsReportingController } from './analytics-reporting.controller';
import { AnalyticsReportingService } from './analytics-reporting.service';

@Module({
  controllers: [AnalyticsController, AnalyticsReportingController],
  providers: [AnalyticsService, AnalyticsReportingService],
})
export class AnalyticsModule {}
