import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  AGENT_MEMORY_KINDS,
  AGENT_MEMORY_SENSITIVITIES,
} from '@adverse/database';
import { PaginationQueryDto } from '../../../common/pagination/pagination.dto';

export class ListAgentMemoryDto extends PaginationQueryDto {
  @IsOptional() @IsString() @MaxLength(160) key?: string;
  @IsOptional() @IsIn(AGENT_MEMORY_KINDS) kind?: string;
  @IsOptional() @IsIn(AGENT_MEMORY_SENSITIVITIES) sensitivity?: string;
  @IsOptional() @IsString() @MaxLength(40) assetType?: string;
  @IsOptional() @IsUUID() assetId?: string;
}
