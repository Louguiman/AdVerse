import {
  IsDateString,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  AGENT_MEMORY_KINDS,
  AGENT_MEMORY_SENSITIVITIES,
} from '@adverse/database';

export class CreateAgentMemoryItemDto {
  @IsString() @MaxLength(160) key!: string;
  @IsOptional() @IsIn(AGENT_MEMORY_KINDS) kind?: string;
  @IsString() @MaxLength(8000) content!: string;
  @IsOptional() @IsIn(AGENT_MEMORY_SENSITIVITIES) sensitivity?: string;
  @IsOptional() @IsString() @MaxLength(40) assetType?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(1) confidence?: number;
  @IsOptional() @IsDateString() freshnessAt?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsOptional() @IsObject() provenance?: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(60) sourceType?: string;
  @IsOptional() @IsString() @MaxLength(120) sourceId?: string;
  @IsOptional() @IsString() @MaxLength(2000) sourceUri?: string;
  @IsOptional() @IsString() @MaxLength(160) sourceLabel?: string;
}
