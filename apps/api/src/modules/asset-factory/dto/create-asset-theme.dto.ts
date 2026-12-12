import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { AssetType } from '@adverse/database';
export class CreateAssetThemeDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsEnum(AssetType) assetType!: AssetType;
  @IsOptional() @IsObject() tokens?: Record<string, unknown>;
  @IsOptional() @IsObject() blueprint?: Record<string, unknown>;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
