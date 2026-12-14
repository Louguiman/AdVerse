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
import { AGENT_MEMORY_SENSITIVITIES } from '@adverse/database';

export class QueryAgentMemoryDto {
  @IsString() @MaxLength(4000) query!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
  @IsOptional() @IsString() @MaxLength(40) assetType?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsIn(AGENT_MEMORY_SENSITIVITIES) maxSensitivity?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() runId?: string;
}
