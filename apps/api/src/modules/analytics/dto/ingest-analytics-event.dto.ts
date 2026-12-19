import { IsBoolean, IsDateString, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class IngestAnalyticsEventDto {
  @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/)
  eventId!: string;

  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsUUID() streamId?: string;
  @IsOptional() @IsUUID() schemaId?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/)
  dedupeKey?: string;

  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsBoolean() consentRequired?: boolean;
  @IsOptional() @IsBoolean() consentGranted?: boolean;
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsObject() normalizedPayload?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
