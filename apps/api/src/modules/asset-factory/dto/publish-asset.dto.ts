import { IsOptional, IsString, MaxLength } from 'class-validator';
export class PublishAssetDto {
  @IsOptional() @IsString() @MaxLength(120) label?: string;
}
