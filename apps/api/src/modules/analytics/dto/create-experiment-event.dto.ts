import { IsDateString, IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { ExperimentEventType } from '@adverse/database';

export class CreateExperimentEventDto {
  @IsUUID() variantId!: string;
  @IsString() @MaxLength(180) subjectKey!: string;
  @IsEnum(ExperimentEventType) eventType!: ExperimentEventType;
  @IsOptional() @IsString() @Matches(/^-?\d+(?:\.\d+)?$/) metricValue?: string;
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
