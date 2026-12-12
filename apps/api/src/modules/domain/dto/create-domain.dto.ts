import { IsEnum, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DomainType } from '@adverse/database';

export class CreateDomainDto {
  @IsString()
  @MaxLength(253)
  @Matches(/^[a-z0-9.-]+$/)
  hostname!: string;

  @IsEnum(DomainType)
  domainType!: DomainType;

  @IsOptional()
  isPrimary?: boolean;
}
