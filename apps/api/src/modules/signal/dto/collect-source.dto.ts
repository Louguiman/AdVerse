import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
export class CollectSourceDto {
  @IsOptional() @IsString() @MaxLength(255) query?: string;
  @IsOptional() @IsString() @MaxLength(2) marketCode?: string;
  @IsOptional() @IsString() @MaxLength(12) locale?: string;
  @IsOptional() @IsInt() @Min(1) @Max(25) limit?: number;
  @IsOptional() @IsString() @MaxLength(120) idempotencyKey?: string;
}
