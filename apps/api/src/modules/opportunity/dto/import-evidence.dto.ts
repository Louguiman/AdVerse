import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsISO8601, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { EVIDENCE_VERIFICATION_STATUSES } from '@adverse/database';
import { EVIDENCE_EXPORT_FORMAT, EVIDENCE_EXPORT_MAX_ITEMS, EVIDENCE_EXPORT_VERSION } from '../evidence-export';

export class ImportEvidenceItemDto {
  @IsString()
  @MaxLength(60)
  evidenceType!: string;

  @IsString()
  @MaxLength(3000)
  claim!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  sourceUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  sourceName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  excerpt?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-fA-F]{64}$/)
  contentHash?: string | null;

  @IsOptional()
  @IsIn([...EVIDENCE_VERIFICATION_STATUSES])
  verificationStatus?: string;

  @IsOptional()
  @IsISO8601()
  observedAt?: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null;

  @IsOptional()
  @IsUUID()
  signalId?: string | null;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}

export class ImportEvidenceDto {
  @IsIn([EVIDENCE_EXPORT_FORMAT])
  format!: string;

  @IsInt()
  @IsIn([EVIDENCE_EXPORT_VERSION])
  version!: number;

  @IsOptional()
  @IsISO8601()
  exportedAt?: string;

  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @IsOptional()
  @IsUUID()
  opportunityId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(EVIDENCE_EXPORT_MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => ImportEvidenceItemDto)
  evidence!: ImportEvidenceItemDto[];
}
