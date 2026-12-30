import { IsBoolean, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateMonetizationScoringConfigDto {
  @IsOptional() @IsString() @Matches(/^[a-z][a-z0-9_]{1,79}$/) @MaxLength(80) key?: string;
  @IsString() @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/) @MaxLength(40) version!: string;
  @IsObject() weights!: Record<string, unknown>;
  @IsOptional() @IsObject() thresholds?: Record<string, unknown>;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
