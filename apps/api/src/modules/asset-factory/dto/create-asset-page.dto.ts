import { IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
export class CreateAssetPageDto {
  @IsString() @MaxLength(160) slug!: string;
  @IsString() @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(60) pageType?: string;
  @IsOptional() @IsString() @MaxLength(30) status?: string;
  @IsOptional() @IsObject() seo?: Record<string, unknown>;
  @IsOptional() @IsObject() content?: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
