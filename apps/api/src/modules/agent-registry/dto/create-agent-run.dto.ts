import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateAgentRunDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  agentVersionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  goal?: string;

  @IsOptional()
  @IsObject()
  input?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  idempotencyKey?: string;
}
