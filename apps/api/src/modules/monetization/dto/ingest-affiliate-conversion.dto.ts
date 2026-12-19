import { IsDateString, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class IngestAffiliateConversionDto {
  @IsString() @MaxLength(80) providerKey!: string;
  @IsString() @MaxLength(160) providerTxId!: string;
  @IsString() @MaxLength(120) linkToken!: string;
  @IsOptional() @IsUUID() clickId?: string;
  @IsString() @Matches(/^-?\d+(\.\d+)?$/) amount!: string;
  @IsOptional() @Matches(/^[A-Za-z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @Matches(/^\d+(\.\d{1,4})?$/) commissionRate?: string;
  @IsOptional() @Matches(/^-?\d+(\.\d+)?$/) commissionAmount?: string;
  @IsOptional() @IsObject() payload?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
