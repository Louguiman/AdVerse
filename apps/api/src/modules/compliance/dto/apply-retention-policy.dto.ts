import { IsBoolean, IsOptional } from 'class-validator';

export class ApplyRetentionPolicyDto {
  @IsOptional() @IsBoolean() dryRun?: boolean;
}
