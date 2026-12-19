import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, ValidateNested } from 'class-validator';

export class CollectAnalyticsEventDto {
  @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/)
  eventId!: string;

  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  sourceKey!: string;

  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  streamKey!: string;

  @IsInt() @Min(1) schemaVersion!: number;
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(180) @Matches(/^[A-Za-z0-9][A-Za-z0-9_.:-]{1,179}$/) dedupeKey?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsObject() consent?: Record<string, boolean>;
}

export class CollectAnalyticsEventsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CollectAnalyticsEventDto)
  events!: CollectAnalyticsEventDto[];
}
