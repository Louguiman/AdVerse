import {
  IsDateString,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateAgentMemoryVersionDto {
  @IsString() @MaxLength(8000) content!: string;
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
