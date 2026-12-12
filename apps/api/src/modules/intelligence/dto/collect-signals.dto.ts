import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
export class CollectSignalsDto {
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsString() @MaxLength(60) provider?: string;
  @IsOptional() @IsString() @MaxLength(255) query?: string;
  @IsOptional() @IsString() @MaxLength(2) marketCode?: string;
  @IsOptional() @IsString() @MaxLength(12) locale?: string;
  @IsOptional() @IsInt() @Min(1) @Max(50) limit?: number;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}
