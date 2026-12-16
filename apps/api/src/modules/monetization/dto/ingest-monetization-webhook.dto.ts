import { IsDateString, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class IngestMonetizationWebhookDto {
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
  @IsDateString()
  receivedAt?: string;

  @IsObject()
  payload!: Record<string, unknown>;
}
