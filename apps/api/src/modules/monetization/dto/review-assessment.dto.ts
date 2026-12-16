import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { MonetizationAssessmentStatus } from '@adverse/database';

export class ReviewAssessmentDto {
  @IsEnum(MonetizationAssessmentStatus) status!: MonetizationAssessmentStatus;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
