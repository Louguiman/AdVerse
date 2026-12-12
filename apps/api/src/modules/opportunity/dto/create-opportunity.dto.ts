import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { SearchIntent } from '@adverse/database';

export class CreateOpportunityDto {
  @IsString()
  @MaxLength(180)
  title!: string;

  @IsOptional()
  @IsString()
  proposition?: string;

  @IsString()
  @MaxLength(180)
  slug!: string;

  @IsOptional()
  @IsString()
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  market?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  language?: string;

  @IsOptional()
  @IsEnum(SearchIntent)
  intent?: SearchIntent;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  recommendedAssetType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;
}
