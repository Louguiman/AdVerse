import { IsOptional, IsString, MaxLength } from 'class-validator';
export class EvaluateOpportunityDto {
  @IsOptional() @IsString() @MaxLength(60) modelVersion?: string;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}
