import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { MonetizationChannelStatus, MonetizationPlacementPolicyStatus } from '@adverse/database';

export class UpdateMonetizationPlacementDto {
  @IsOptional() @IsString() @MaxLength(120) slot?: string;
  @IsOptional() @IsString() @MaxLength(60) format?: string;
  @IsOptional() @IsString() @MaxLength(60) position?: string;
  @IsOptional() @IsString() @MaxLength(80) reportingUnit?: string;
  @IsOptional() @IsEnum(MonetizationChannelStatus) status?: MonetizationChannelStatus;
  @IsOptional() @IsBoolean() requiresConsent?: boolean;
  @IsOptional() @IsEnum(MonetizationPlacementPolicyStatus) policyStatus?: MonetizationPlacementPolicyStatus;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
