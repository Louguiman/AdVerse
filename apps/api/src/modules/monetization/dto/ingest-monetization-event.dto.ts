import { IsBoolean, IsDateString, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class IngestMonetizationEventDto {
  @IsString()
  @MaxLength(80)
  providerKey!: string;

  @IsString()
  @MaxLength(180)
  providerEventId!: string;

  @IsString()
  @MaxLength(120)
  eventType!: string;

  @IsOptional()
  @IsUUID()
  providerAccountId?: string;

  @IsOptional()
  @IsBoolean()
  signatureValid?: boolean;

  @IsOptional()
  @IsDateString()
  receivedAt?: string;

  @IsObject()
  payload!: Record<string, unknown>;
}
