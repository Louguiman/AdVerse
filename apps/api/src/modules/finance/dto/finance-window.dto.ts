import { IsDateString, IsOptional, IsUUID, Matches } from 'class-validator';

export class FinanceWindowDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
}
