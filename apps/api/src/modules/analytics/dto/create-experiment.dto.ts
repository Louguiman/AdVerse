import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsNumber, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class CreateExperimentVariantDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsString() @MaxLength(160) name!: string;
  @IsBoolean() isControl!: boolean;
  @IsNumber() @Min(0) @Max(1) allocation!: number;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
}

export class CreateExperimentDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsString() @MaxLength(160) name!: string;
  @IsString() hypothesis!: string;
  @IsString() @MaxLength(80) primaryMetric!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) guardrails?: unknown[];
  @IsOptional() @IsInt() @Min(1) sampleSize?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) trafficSplit?: number;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => CreateExperimentVariantDto)
  variants!: CreateExperimentVariantDto[];
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
