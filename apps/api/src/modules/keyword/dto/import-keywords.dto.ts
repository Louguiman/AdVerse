import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { SearchIntent } from '@adverse/database';

class ImportKeywordItemDto {
  @IsString() @MaxLength(255) term!: string;
  @IsOptional() @IsString() @MaxLength(12) language?: string;
  @IsOptional() @IsString() @MaxLength(8) country?: string;
  @IsOptional() @IsEnum(SearchIntent) intent?: SearchIntent;
  @IsOptional() @IsUUID() topicId?: string;
}

export class ImportKeywordsDto {
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ImportKeywordItemDto)
  items!: ImportKeywordItemDto[];
}
