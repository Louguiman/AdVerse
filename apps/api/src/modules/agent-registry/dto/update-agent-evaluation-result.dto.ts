import { IsOptional, IsString } from 'class-validator';

export class UpdateAgentEvaluationResultDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() score?: string | number;
}
