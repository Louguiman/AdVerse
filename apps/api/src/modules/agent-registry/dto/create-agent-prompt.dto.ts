import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { AgentPromptStatus } from '@adverse/database';

export class CreateAgentPromptDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() content!: string;
  @IsOptional() @IsObject() variables?: Record<string, unknown>;
  @IsOptional() @IsEnum(AgentPromptStatus) status?: AgentPromptStatus;
}
