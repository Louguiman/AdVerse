import { IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class ExecuteRecommendationDto {
  @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/) idempotencyKey!: string;
  @IsOptional() @IsObject() payload?: Record<string, unknown>;
}
