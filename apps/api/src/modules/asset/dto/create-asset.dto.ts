import { IsArray, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AssetType } from '@adverse/database';

export class CreateAssetDto {
  @IsUUID()
  portfolioId!: string;

  @IsString()
  @MaxLength(160)
  name!: string;

  @IsString()
  @MaxLength(140)
  slug!: string;

  @IsEnum(AssetType)
  type!: AssetType;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  primaryLocale?: string;

  @IsOptional()
  @IsArray()
  targetMarkets?: string[];
}
