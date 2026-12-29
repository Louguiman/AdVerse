import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class LaunchOpportunityDto {
  @IsUUID()
  portfolioId!: string;

  @IsString()
  @MaxLength(160)
  name!: string;

  @IsString()
  @MaxLength(140)
  slug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  primaryLocale?: string;

  @IsOptional()
  @IsUUID()
  proposalId?: string;
}
