import { IsOptional, IsString, MaxLength } from 'class-validator';
export class ArchiveSignalDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
