import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
export class EvaluateOpportunityDto {
  @IsOptional() @IsString() @MaxLength(60) modelVersion?: string;
  @IsOptional() @IsString() @MaxLength(30) @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/) scoringVersion?: string;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}
