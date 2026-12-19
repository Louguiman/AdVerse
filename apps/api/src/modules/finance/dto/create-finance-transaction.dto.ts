import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { FinanceEntrySide, FinanceRecognitionStatus } from '@adverse/database';

export class CreateFinanceEntryDto {
  @IsUUID() accountId!: string;
  @IsEnum(FinanceEntrySide) side!: FinanceEntrySide;
  @Matches(/^\d+(\.\d{1,4})?$/) amount!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsEnum(FinanceRecognitionStatus) recognitionStatus?: FinanceRecognitionStatus;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsUUID() attributionId?: string;
  @IsOptional() @IsString() @MaxLength(40) sourceType?: string;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CreateFinanceTransactionDto {
  @IsString() @MaxLength(180) transactionKey!: string;
  @IsString() @MaxLength(240) description!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() @MaxLength(40) sourceType?: string;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => CreateFinanceEntryDto)
  entries!: CreateFinanceEntryDto[];
}
