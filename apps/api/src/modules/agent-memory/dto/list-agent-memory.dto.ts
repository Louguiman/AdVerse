import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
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

export class ListAgentMemoryDto {
  @IsOptional() @IsString() @MaxLength(160) key?: string;
  @IsOptional() @IsIn(AGENT_MEMORY_KINDS) kind?: string;
  @IsOptional() @IsIn(AGENT_MEMORY_SENSITIVITIES) sensitivity?: string;
  @IsOptional() @IsString() @MaxLength(40) assetType?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
