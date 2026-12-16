import { IsEnum, IsObject, IsOptional, IsUUID } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class CreateChannelConfigurationDto {
  @IsOptional() @IsUUID() providerAccountId?: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
