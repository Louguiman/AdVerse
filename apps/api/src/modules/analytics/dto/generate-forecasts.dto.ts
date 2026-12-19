import { IsDateString, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

export class GenerateForecastsDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsString() @MaxLength(80) metricKey!: string;
  @IsInt() @Min(1) horizonDays!: number;
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
}
