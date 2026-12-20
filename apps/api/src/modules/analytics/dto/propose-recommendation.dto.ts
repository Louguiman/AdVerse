import { IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { RecommendationActionType } from '@adverse/database';
import { IsEnum } from 'class-validator';

export class ProposeRecommendationDto {
  @IsOptional() @IsString() @MaxLength(180) @Matches(/^[a-z0-9][a-z0-9_.:-]{1,179}$/) key?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsUUID() insightId?: string;
  @IsEnum(RecommendationActionType) actionType!: RecommendationActionType;
  @IsString() @MaxLength(160) title!: string;
  @IsString() rationale!: string;
  @IsOptional() @IsObject() evidence?: Record<string, unknown>;
  @IsOptional() @IsObject() projectedImpact?: Record<string, unknown>;
  @IsString() @Matches(/^(0|1|0\.\d{1,4})$/) confidence!: string;
}
