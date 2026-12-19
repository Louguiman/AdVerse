import { IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AnalyticsStreamStatus } from '@adverse/database';

export class CreateAnalyticsStreamDto {
  @IsOptional() @IsUUID() sourceId?: string;
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.:-]{1,79}$/)
  eventType!: string;

  @IsOptional() @IsEnum(AnalyticsStreamStatus) status?: AnalyticsStreamStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
