import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';

export const PROVIDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,59}$/;

export class CreateProviderQuotaConfigDto {
  @IsString()
  @Matches(PROVIDER_ID_PATTERN)
  providerId!: string;

  @IsInt()
  @Min(1)
  maxRequests!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxCost?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
