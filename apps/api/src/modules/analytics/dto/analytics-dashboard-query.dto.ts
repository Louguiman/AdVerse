import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AnalyticsFeedKind } from '@adverse/database';

export class AnalyticsDashboardQueryDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsUUID() portfolioId?: string;
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
  @IsOptional() @IsString() @MaxLength(3) currency?: string;
  @IsOptional() @IsEnum(AnalyticsFeedKind) feed?: AnalyticsFeedKind;
}
