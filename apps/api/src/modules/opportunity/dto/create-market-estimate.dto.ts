import { IsArray, IsNumberString, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
export class CreateMarketEstimateDto {
  @IsString() @MaxLength(80) metricKey!: string;
  @IsNumberString() value!: string;
  @IsString() @MaxLength(30) unit!: string;
  @IsOptional() @IsString() @MaxLength(3) currencyCode?: string;
  @IsString() @MaxLength(20) scenario!: string;
  @IsOptional() @IsObject() assumptions?: Record<string, unknown>;
  @IsOptional() @IsArray() sourceEvidenceIds?: string[];
}
