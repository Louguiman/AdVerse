import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BillingInvoiceStatus } from '@adverse/database';
import { PaginationQueryDto } from '../../../common/pagination/pagination.dto';

export class CreateBillingInvoiceLineDto {
  @IsString() @MaxLength(240) description!: string;
  @IsInt() @Min(1) @Max(100000) quantity!: number;
  @Matches(/^\d+(\.\d{1,6})?$/) unitAmount!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CreateBillingInvoiceDto {
  @IsString() @MaxLength(80) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.-]{1,79}$/) number!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @Matches(/^\d+(\.\d{1,6})?$/) taxAmount?: string;
  @IsOptional() @IsString() @MaxLength(60) planKey?: string;
  @IsOptional() @IsDateString() periodStart?: string;
  @IsOptional() @IsDateString() periodEnd?: string;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CreateBillingInvoiceLineDto)
  lines!: CreateBillingInvoiceLineDto[];
}

export class ListBillingInvoicesDto extends PaginationQueryDto {
  @IsOptional() @IsEnum(BillingInvoiceStatus) status?: BillingInvoiceStatus;
}

export class FailBillingPaymentDto {
  @IsString() @MaxLength(80) failureCode!: string;
  @IsOptional() @IsString() @MaxLength(500) failureMessage?: string;
}

export class VoidBillingInvoiceDto {
  @IsOptional() @IsString() @MaxLength(240) reason?: string;
}
