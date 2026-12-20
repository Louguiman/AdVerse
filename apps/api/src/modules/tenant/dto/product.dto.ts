import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { TenantPlanStatus } from '@adverse/database';

export class CreateTenantPlanDto {
  @IsString() @MaxLength(60) @Matches(/^[a-z0-9][a-z0-9_.-]{1,59}$/)
  key!: string;

  @IsString() @MaxLength(120) name!: string;

  @IsOptional() @IsString() @MaxLength(500) description?: string;

  @IsOptional() @IsEnum(TenantPlanStatus) status?: TenantPlanStatus;

  @IsOptional() @IsObject() limits?: Record<string, unknown>;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class SwitchPlanDto {
  @IsString() @MaxLength(60) @Matches(/^[a-z0-9][a-z0-9_.-]{1,59}$/)
  planKey!: string;
}

export class SetEntitlementDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z][a-z0-9_]{1,79}$/)
  key!: string;

  @IsString() @Matches(/^\d+(?:\.\d{1,6})?$/)
  value!: string;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CreateFeatureFlagDto {
  @IsString() @MaxLength(100) @Matches(/^[a-z0-9][a-z0-9_.-]{1,99}$/)
  key!: string;

  @IsBoolean() enabled!: boolean;

  @IsString() @Matches(/^(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?)$/)
  rollout!: string;

  @IsOptional() @IsString() @MaxLength(500) description?: string;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class UpdateFeatureFlagDto {
  @IsOptional() @IsBoolean() enabled?: boolean;

  @IsOptional() @IsString() @Matches(/^(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?)$/)
  rollout?: string;

  @IsOptional() @IsString() @MaxLength(500) description?: string;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
