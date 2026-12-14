import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UpdateAgentOpsPolicyDto {
  @IsOptional() @IsBoolean() runtimeEnabled?: boolean;
  @IsOptional() @IsBoolean() workspaceKillSwitch?: boolean;
  @IsOptional() @IsObject() agentKillSwitches?: Record<string, boolean>;
  @IsOptional() @IsObject() providerKillSwitches?: Record<string, boolean>;
  @IsOptional() @Matches(/^\d{1,20}$/) dailyCostLimitMicrosUsd?: string | null;
  @IsOptional() @IsObject() providerDailyCostLimitsMicrosUsd?: Record<string, string>;
  @IsOptional() @Matches(/^\d{1,20}$/) maxCostPerRunMicrosUsd?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) maxConcurrentRuns?: number;
}
