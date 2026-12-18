import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class ReconciliationWindowDto {
  @IsOptional()
  @IsUUID()
  assetId?: string;

  @IsOptional()
  @IsDateString()
  windowStart?: string;

  @IsOptional()
  @IsDateString()
  windowEnd?: string;
}
