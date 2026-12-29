import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsObject, IsOptional, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import type { OpportunityScoreWeights } from '@adverse/database';

export class ScoringWeightsDto implements Partial<OpportunityScoreWeights> {
  @IsOptional() @IsNumber() @Min(0) @Max(1) demand?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) monetization?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) competition?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) intent?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) execution?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) fit?: number;
}

export class CreateScoringConfigDto {
  @IsOptional() @Matches(/^[a-z0-9][a-z0-9_-]{0,59}$/) key?: string;

  @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/, { message: 'version must be 1-30 alphanumeric, dot, dash or underscore characters' })
  @MaxLength(30)
  version!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ScoringWeightsDto)
  weights?: ScoringWeightsDto;

  @IsOptional() @IsNumber() @Min(0) @Max(100) staleTotalPenaltyPoints?: number;

  @IsOptional() @IsInt() @Min(1) @Max(365) staleAfterDays?: number;

  @IsOptional() @IsNumber() @Min(0.01) @Max(100) riskLowThreshold?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(100) riskMediumThreshold?: number;

  @IsOptional() @IsBoolean() isActive?: boolean;
}
