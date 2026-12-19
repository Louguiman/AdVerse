import { IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AnalyticsSourceStatus } from '@adverse/database';

export class CreateAnalyticsConnectionDto {
  @IsUUID() sourceId!: string;
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsOptional() @IsEnum(AnalyticsSourceStatus) status?: AnalyticsSourceStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(200) secretRef?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
