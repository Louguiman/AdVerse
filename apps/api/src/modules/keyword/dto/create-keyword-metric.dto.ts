import { IsDateString, IsInt, IsNumber, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';
export class CreateKeywordMetricDto {
  @IsString() @MaxLength(80) source!: string;
  @IsDateString() observedOn!: string;
  @IsOptional() @IsInt() @Min(0) searchVolume?: number;
  @IsOptional() @IsNumber() difficulty?: number;
  @IsOptional() @IsNumber() cpc?: number;
  @IsOptional() @IsString() @MaxLength(8) currency?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
