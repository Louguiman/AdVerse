import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, IsUUID, IsUrl, Matches, MaxLength } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class CreateAffiliateLinkDto {
  @IsUUID() campaignId!: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(120) token!: string;
  @IsUrl({ protocols: ['https'], require_tld: false }) destinationUrl!: string;
  @IsOptional() @IsString() @MaxLength(240) disclosureText?: string;
  @IsOptional() @IsBoolean() requiresDisclosure?: boolean;
  @IsOptional() @IsString() @MaxLength(120) rel?: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @Matches(/^\d+(\.\d{1,4})?$/) commissionRate?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
