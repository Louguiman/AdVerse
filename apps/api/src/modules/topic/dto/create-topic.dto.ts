import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
export class CreateTopicDto {
  @IsOptional() @IsUUID() parentId?: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(160) slug!: string;
  @IsOptional() @IsString() @MaxLength(80) taxonomy?: string;
}
