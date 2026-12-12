import { IsBoolean, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateSignalSourceDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(60) type!: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsBoolean() isEnabled?: boolean;
}
