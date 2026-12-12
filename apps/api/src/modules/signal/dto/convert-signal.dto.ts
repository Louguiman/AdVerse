import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ConvertSignalDto {
  @IsString() @MaxLength(180) title!: string;
  @IsString() @MaxLength(180) slug!: string;
  @IsOptional() @IsString() summary?: string;
  @IsOptional() @IsString() @MaxLength(80) market?: string;
  @IsOptional() @IsString() @MaxLength(12) language?: string;
}
