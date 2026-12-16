import { IsEnum, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class CreateMonetizationProfileDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsString() @MaxLength(40) scoringVersion?: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
