import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class CreateAffiliateProgramDto {
  @IsString() @MaxLength(80) providerKey!: string;
  @IsString() @MaxLength(120) externalProgramId!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(200) secretRef?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
