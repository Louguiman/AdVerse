import { IsOptional, IsString, MaxLength } from 'class-validator';
export class EnrichOpportunityDto {
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}
