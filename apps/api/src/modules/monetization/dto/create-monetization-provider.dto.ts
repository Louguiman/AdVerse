import { IsArray, IsBoolean, IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { MONETIZATION_PROVIDER_CAPABILITIES } from '@adverse/database';

export class CreateMonetizationProviderDto {
  @IsString() @Matches(/^[a-z][a-z0-9-]{1,59}$/) providerKey!: string;
  @IsString() @MaxLength(120) name!: string;
  @IsOptional() @IsArray() @IsEnum(MONETIZATION_PROVIDER_CAPABILITIES, { each: true }) capabilities?: string[];
  @IsOptional() @IsObject() configSchema?: Record<string, unknown>;
  @IsOptional() @IsEnum(['active', 'disabled']) status?: 'active' | 'disabled';
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
