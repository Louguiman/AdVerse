import { IsEnum, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { MonetizationAssessmentStatus } from '@adverse/database';

export class CreateAssessmentDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsUUID() profileId?: string;
  @IsOptional() @IsEnum(MonetizationAssessmentStatus) status?: MonetizationAssessmentStatus;
  @IsOptional() @IsString() @MaxLength(40) scoringVersion?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) score?: number;
  @IsOptional() @IsObject() recommendation?: Record<string, unknown>;
  @IsOptional() @IsObject() inputs?: Record<string, unknown>;
  @IsOptional() @IsObject() rationale?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
