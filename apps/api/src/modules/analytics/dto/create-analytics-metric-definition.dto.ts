import { IsArray, IsEnum, IsInt, IsObject, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { AnalyticsMetricStatus, AnalyticsMetricValueType } from '@adverse/database';

export class CreateAnalyticsMetricDefinitionDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsInt() @Min(1) version!: number;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() @MaxLength(20) unit?: string;
  @IsOptional() @IsEnum(AnalyticsMetricValueType) valueType?: AnalyticsMetricValueType;
  @IsOptional() @IsString() @MaxLength(20) aggregation?: string;
  @IsOptional() @IsArray() dimensions?: unknown[];
  @IsOptional() @IsObject() jsonSchema?: Record<string, unknown>;
  @IsOptional() @IsEnum(AnalyticsMetricStatus) status?: AnalyticsMetricStatus;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
