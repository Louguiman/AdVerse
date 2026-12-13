import { IsBoolean, IsEnum, IsNumber, IsOptional, IsObject, IsString, MaxLength } from 'class-validator';
import { AgentEvaluationStatus } from '@adverse/database';

export class CreateAgentEvaluationDto {
  @IsOptional() @IsString() @MaxLength(120) datasetKey?: string;
}

export class RecordAgentEvaluationResultDto {
  @IsEnum(AgentEvaluationStatus) status!: AgentEvaluationStatus;
  @IsOptional() @IsNumber() score?: number;
  @IsOptional() @IsBoolean() passed?: boolean;
  @IsOptional() @IsObject() results?: Record<string, unknown>;
  @IsOptional() @IsString() error?: string;
}
