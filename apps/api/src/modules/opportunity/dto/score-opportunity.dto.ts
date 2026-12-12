import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ScoreOpportunityDto {
  @IsNumber() @Min(0) @Max(100) demandScore!: number;
  @IsNumber() @Min(0) @Max(100) monetizationScore!: number;
  @IsNumber() @Min(0) @Max(100) competitionScore!: number;
  @IsNumber() @Min(0) @Max(100) intentScore!: number;
  @IsNumber() @Min(0) @Max(100) executionScore!: number;
  @IsNumber() @Min(0) @Max(100) fitScore!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) confidenceScore?: number;
  @IsOptional() @IsString() @MaxLength(60) modelVersion?: string;
}
