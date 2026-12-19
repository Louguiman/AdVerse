import { IsEnum, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class CreateAffiliateAccountDto {
  @IsUUID() programId!: string;
  @IsOptional() @IsUUID() providerAccountId?: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(200) secretRef?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
