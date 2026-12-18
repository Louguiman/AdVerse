import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { MonetizationAttributionStatus } from '@adverse/database';

export class ListMonetizationAttributionsDto {
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @IsOptional()
  @IsUUID()
  assetId?: string;

  @IsOptional()
  @IsEnum(MonetizationAttributionStatus)
  status?: MonetizationAttributionStatus;
}
