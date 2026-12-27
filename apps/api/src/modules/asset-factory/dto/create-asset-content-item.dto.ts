import { IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateAssetContentItemDto {
  @IsString() @MaxLength(120) key!: string;
  @IsString() @MaxLength(200) title!: string;
  @IsString() body!: string;
  @IsOptional() @IsUUID() pageId?: string;
  @IsOptional() @IsString() @MaxLength(30) status?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
