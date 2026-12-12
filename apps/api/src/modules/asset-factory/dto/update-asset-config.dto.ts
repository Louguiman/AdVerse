import { IsObject, IsOptional, IsUUID } from 'class-validator';
export class UpdateAssetFactoryConfigDto {
  @IsOptional() @IsUUID() themeId?: string | null;
  @IsOptional() @IsObject() siteConfig?: Record<string, unknown>;
  @IsOptional() @IsObject() seoConfig?: Record<string, unknown>;
  @IsOptional() @IsObject() contentPlan?: Record<string, unknown>;
  @IsObject() config!: Record<string, unknown>;
}
