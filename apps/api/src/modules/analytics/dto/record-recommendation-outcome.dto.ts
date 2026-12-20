import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class RecordRecommendationOutcomeDto {
  @IsObject() outcome!: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
