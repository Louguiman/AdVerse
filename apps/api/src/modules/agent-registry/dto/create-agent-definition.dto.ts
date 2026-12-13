import { IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';
import { AgentDefinitionStatus } from '@adverse/database';

export class CreateAgentDefinitionDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsString() status?: AgentDefinitionStatus;
  @IsOptional() @IsString() objective?: string;
  @IsOptional() @IsString() instructions?: string;
  @IsOptional() inputSchema?: Record<string, unknown>;
  @IsOptional() outputSchema?: Record<string, unknown>;
  @IsOptional() @IsUUID() modelPolicyId?: string;
  @IsOptional() toolKeys?: string[];
  @IsOptional() definition?: Record<string, unknown>;
}
