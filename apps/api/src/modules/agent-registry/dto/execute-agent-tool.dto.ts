import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class ExecuteAgentToolDto {
  @IsObject()
  input!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  runId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  approvalId?: string;
}
