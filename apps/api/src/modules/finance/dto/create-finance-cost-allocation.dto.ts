import { IsDateString, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';

export class CreateFinanceCostAllocationDto {
  @IsString() @MaxLength(80) key!: string;
  @IsOptional() @IsInt() @Min(1) version?: number;
  @IsDateString() periodStart!: string;
  @IsDateString() periodEnd!: string;
  @Matches(/^\d+(\.\d{1,4})?$/) amount!: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsString() @MaxLength(40) allocationBasis?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
