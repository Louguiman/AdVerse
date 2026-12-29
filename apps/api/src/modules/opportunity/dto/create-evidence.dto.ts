import { IsIn, IsISO8601, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { EVIDENCE_VERIFICATION_STATUSES } from '@adverse/database';

export class CreateEvidenceDto {
  @IsString()
  @MaxLength(60)
  evidenceType!: string;

  @IsString()
  @MaxLength(3000)
  claim!: string;

  @IsOptional()
  @IsUUID()
  signalId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  sourceUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  sourceName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  excerpt?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-fA-F]{64}$/)
  contentHash?: string;

  @IsOptional()
  @IsIn([...EVIDENCE_VERIFICATION_STATUSES])
  verificationStatus?: string;

  @IsOptional()
  @IsISO8601()
  observedAt?: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}
