import { IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { FinanceAccountType } from '@adverse/database';

export class CreateFinanceAccountDto {
  @IsString() @MaxLength(40) code!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsEnum(FinanceAccountType) type!: FinanceAccountType;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() @MaxLength(160) externalRef?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
