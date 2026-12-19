import { IsDateString, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class IngestAffiliatePayoutDto {
  @IsUUID() accountId!: string;
  @IsString() @MaxLength(80) providerKey!: string;
  @IsString() @MaxLength(160) providerTxId!: string;
  @IsString() @Matches(/^-?\d+(\.\d+)?$/) amount!: string;
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string;
  @IsDateString() periodStart!: string;
  @IsDateString() periodEnd!: string;
  @IsOptional() @IsObject() payload?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
