import { IsEnum, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator';
import { RetentionAction, RetentionPolicyStatus } from '@adverse/database';

export class UpsertRetentionPolicyDto {
  @IsInt() @Min(1) @Max(3650) retentionDays!: number;
  @IsOptional() @IsEnum(RetentionAction) action?: RetentionAction;
  @IsOptional() @IsEnum(RetentionPolicyStatus) status?: RetentionPolicyStatus;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
