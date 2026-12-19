import { IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AnalyticsSourceKind, AnalyticsSourceStatus } from '@adverse/database';

export class CreateAnalyticsSourceDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsString() @MaxLength(160) name!: string;
  @IsEnum(AnalyticsSourceKind) kind!: AnalyticsSourceKind;
  @IsOptional() @IsEnum(AnalyticsSourceStatus) status?: AnalyticsSourceStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(200) secretRef?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
