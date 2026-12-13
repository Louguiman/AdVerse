import { IsEnum, IsInt, IsNumberString, IsObject, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { AgentResourceStatus } from '@adverse/database';

export class CreateAgentModelPolicyDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_-]*$/) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(60) provider!: string;
  @IsString() @MaxLength(120) model!: string;
  @IsOptional() @IsObject() parameters?: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(1) maxInputTokens?: number;
  @IsOptional() @IsInt() @Min(1) maxOutputTokens?: number;
  @IsOptional() @IsNumberString() maxCostPerRun?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currencyCode?: string;
  @IsOptional() @IsEnum(AgentResourceStatus) status?: AgentResourceStatus;
}
