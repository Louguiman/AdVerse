import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { AffiliateSettlementStatus } from '@adverse/database';

export class UpdateAffiliateSettlementDto {
  @IsEnum(AffiliateSettlementStatus) status!: AffiliateSettlementStatus;
  @IsOptional() @IsString() @MaxLength(240) reason?: string;
}
