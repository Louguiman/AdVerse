import { IsDateString, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MonetizationPolicyDecisionStatus } from '@adverse/database';

export class RecordMonetizationPolicyDecisionDto {
  @IsIn(['placement', 'channel', 'asset', 'provider_account'])
  subjectType!: string;

  @IsUUID()
  subjectId!: string;

  @IsString()
  @MaxLength(80)
  policyKey!: string;

  @IsEnum(MonetizationPolicyDecisionStatus)
  status!: MonetizationPolicyDecisionStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsObject()
  evidence?: Record<string, unknown>;

  @IsOptional()
  @IsDateString()
  evaluatedAt?: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
