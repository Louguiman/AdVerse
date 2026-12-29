import { IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { SIGNAL_SOURCE_TYPES } from '../../intelligence/source-config';

export class CreateSignalSourceDto {
  @IsString() @MaxLength(80) key!: string;
  @IsString() @MaxLength(120) name!: string;
  @IsString() @IsIn([...SIGNAL_SOURCE_TYPES]) type!: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsBoolean() isEnabled?: boolean;
}
