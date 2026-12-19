import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { AnalyticsInsightKind, AnalyticsInsightStatus } from '@adverse/database';

export class ListInsightsQueryDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsEnum(AnalyticsInsightKind) kind?: AnalyticsInsightKind;
  @IsOptional() @IsEnum(AnalyticsInsightStatus) status?: AnalyticsInsightStatus;
}
