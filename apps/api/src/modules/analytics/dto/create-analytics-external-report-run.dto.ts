import { IsDateString, IsEnum, IsString, IsUUID, MaxLength } from 'class-validator';
import { AnalyticsFeedKind } from '@adverse/database';

export class CreateAnalyticsExternalReportRunDto {
  @IsUUID() connectionId!: string;
  @IsString() @MaxLength(80) providerKey!: string;
  @IsEnum(AnalyticsFeedKind) feedKind!: AnalyticsFeedKind;
  @IsDateString() windowStart!: string;
  @IsDateString() windowEnd!: string;
}
