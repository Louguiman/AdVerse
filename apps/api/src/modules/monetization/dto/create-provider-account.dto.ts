import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { MonetizationProviderAccountStatus } from '@adverse/database';

export class CreateProviderAccountDto {
  @IsString() @MaxLength(80) providerKey!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsEnum(MonetizationProviderAccountStatus) status?: MonetizationProviderAccountStatus;
  @IsOptional() @IsString() @MaxLength(255) secretRef?: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
