import { IsEnum, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MonetizationChannelKind, MonetizationChannelStatus } from '@adverse/database';

export class CreateMonetizationChannelDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsEnum(MonetizationChannelKind) kind!: MonetizationChannelKind;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsString() @MaxLength(80) providerKey?: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
