import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { RecommendationStatus } from '@adverse/database';

export class ListRecommendationsQueryDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsEnum(RecommendationStatus) status?: RecommendationStatus;
}
