import { IsEnum, IsOptional } from 'class-validator';
import { AnalyticsExternalReportRunStatus, AnalyticsFeedKind } from '@adverse/database';

export class ListAnalyticsExternalReportRunsDto {
  @IsOptional() @IsEnum(AnalyticsFeedKind) feedKind?: AnalyticsFeedKind;
  @IsOptional() @IsEnum(AnalyticsExternalReportRunStatus) status?: AnalyticsExternalReportRunStatus;
}
