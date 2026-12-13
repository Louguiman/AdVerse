import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';
import { AgentToolRiskLevel, AgentResourceStatus } from '@adverse/database';

export class CreateAgentToolDto {
  @IsString() @MaxLength(120) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() inputSchema?: Record<string, unknown>;
  @IsOptional() outputSchema?: Record<string, unknown>;
  @IsOptional() @IsString() riskLevel?: string;
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
  @IsOptional() @IsUUID() createdBy?: string;
}
