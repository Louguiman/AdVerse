import { IsDateString, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class DetectInsightsDto {
  @IsUUID() assetId!: string;
  @IsOptional() @IsString() @MaxLength(80) metricKey?: string;
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
}
