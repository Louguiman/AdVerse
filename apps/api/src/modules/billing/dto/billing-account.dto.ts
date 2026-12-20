import { IsEmail, IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { BillingAccountStatus } from '@adverse/database';

export class UpsertBillingAccountDto {
  @IsOptional() @IsString() @MaxLength(80) providerKey?: string;
  @IsOptional() @IsEmail() @MaxLength(320) billingEmail?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsEnum(BillingAccountStatus) status?: BillingAccountStatus;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
