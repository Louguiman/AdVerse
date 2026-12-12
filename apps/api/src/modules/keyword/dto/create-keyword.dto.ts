import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { SearchIntent } from '@adverse/database';
export class CreateKeywordDto {
  @IsOptional() @IsUUID() topicId?: string;
  @IsString() @MaxLength(255) term!: string;
  @IsOptional() @IsString() @MaxLength(12) language?: string;
  @IsOptional() @IsString() @MaxLength(8) country?: string;
  @IsOptional() @IsEnum(SearchIntent) intent?: SearchIntent;
}
