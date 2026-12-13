import { IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';
import { AgentEvaluationStatus } from '@adverse/database';

export class CreateAgentEvaluationDto {
  @IsOptional() @IsUUID() agentVersionId?: string;
  @IsString() @MaxLength(120) datasetKey!: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() @MaxLength(20) score?: string;
  @IsOptional() metrics?: Record<string, unknown>;
  @IsOptional() results?: Record<string, unknown>;
}
