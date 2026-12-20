import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateApiKeyDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(80, { each: true })
  scopes!: string[];
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
