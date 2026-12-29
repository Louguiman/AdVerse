import { IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class ScoreOpportunityDto {
  @IsNumber() @Min(0) @Max(100) demandScore!: number;
  @IsNumber() @Min(0) @Max(100) monetizationScore!: number;
  @IsNumber() @Min(0) @Max(100) competitionScore!: number;
  @IsNumber() @Min(0) @Max(100) intentScore!: number;
  @IsNumber() @Min(0) @Max(100) executionScore!: number;
  @IsNumber() @Min(0) @Max(100) fitScore!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) confidenceScore?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) overrideReason?: string;
  @IsOptional() @IsString() @MaxLength(30) @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/) scoringVersion?: string;
  @IsOptional() @IsString() @MaxLength(60) modelVersion?: string;
}
