import { IsArray, IsBoolean, IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { AssetType } from '@adverse/database';

export class CreateAssetTemplateDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsEnum(AssetType) assetType!: AssetType;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) capabilities?: string[];
  @IsOptional() @IsArray() @IsObject({ each: true }) blockSchemas?: Record<string, unknown>[];
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
