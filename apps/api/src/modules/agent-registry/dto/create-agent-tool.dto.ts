import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { AgentResourceStatus, AgentToolRiskLevel } from '@adverse/database';

export class CreateAgentToolDto {
  @IsString() @MaxLength(120) @Matches(/^[a-z0-9][a-z0-9._-]*$/) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(AgentToolRiskLevel) riskLevel?: AgentToolRiskLevel;
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsEnum(AgentResourceStatus) status?: AgentResourceStatus;
}
