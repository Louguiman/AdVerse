import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { SearchIntent } from '@adverse/database';
export class CreateKeywordClusterDto {
  @IsOptional() @IsUUID() topicId?: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(160) slug!: string;
  @IsOptional() @IsEnum(SearchIntent) intent?: SearchIntent;
  @IsOptional() @IsString() @MaxLength(12) language?: string;
}
