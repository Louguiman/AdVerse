import { IsOptional, IsString, MaxLength, IsUUID, IsInt } from 'class-validator';
import { AgentResourceStatus } from '@adverse/database';

export class CreateAgentModelPolicyDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsString() @MaxLength(60) provider!: string;
  @IsString() @MaxLength(120) model!: string;
  @IsOptional() parameters?: Record<string, unknown>;
  @IsOptional() @IsInt() maxInputTokens?: number;
  @IsOptional() @IsInt() maxOutputTokens?: number;
  @IsOptional() @IsString() maxCostPerRun?: string;
  @IsOptional() @IsString() @MaxLength(3) currencyCode?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() createdBy?: string;
}
