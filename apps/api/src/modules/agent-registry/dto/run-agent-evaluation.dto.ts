import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class RunAgentEvaluationDto {
  @IsOptional() @IsString() @MaxLength(200) model?: string;
  @IsOptional() @IsString() @MaxLength(80) task?: string;
  @IsOptional() @IsObject() variables?: Record<string, string | number | boolean>;
  @IsOptional() @IsObject() jsonSchema?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(4000) input?: string;
}
