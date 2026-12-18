import { IsDateString, IsOptional } from 'class-validator';

export class RequestMonetizationSyncDto {
  @IsOptional()
  @IsDateString()
  windowStart?: string;

  @IsOptional()
  @IsDateString()
  windowEnd?: string;
}
