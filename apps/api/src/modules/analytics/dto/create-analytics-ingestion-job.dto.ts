import { IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateAnalyticsIngestionJobDto {
  @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/)
  idempotencyKey!: string;

  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsUUID() streamId?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
