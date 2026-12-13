import { IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';
import { AgentPromptStatus } from '@adverse/database';

export class CreateAgentPromptDto {
  @IsOptional() @IsUUID() agentVersionId?: string;
  @IsString() @MaxLength(80) key!: string;
  @IsString() content!: string;
  @IsOptional() variables?: Record<string, unknown>;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() createdBy?: string;
}
