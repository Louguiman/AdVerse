import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { RecommendationApprovalDecision } from '@adverse/database';

export class DecideRecommendationDto {
  @IsEnum(RecommendationApprovalDecision) decision!: RecommendationApprovalDecision;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
