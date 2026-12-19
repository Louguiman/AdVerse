import { IsDateString, IsOptional } from 'class-validator';

export class RefreshAssetScoreDto {
  @IsOptional() @IsDateString() windowStart?: string;
  @IsOptional() @IsDateString() windowEnd?: string;
}
