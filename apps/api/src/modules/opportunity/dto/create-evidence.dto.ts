import { IsISO8601, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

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
  sourceUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  sourceName?: string;

  @IsOptional()
  @IsString()
  excerpt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  contentHash?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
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
