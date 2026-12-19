import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class AnalyticsAggregateQueryDto {
  @IsOptional() @IsUUID() streamId?: string;
  @IsOptional() @IsString() @MaxLength(80) metricKey?: string;
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
}
