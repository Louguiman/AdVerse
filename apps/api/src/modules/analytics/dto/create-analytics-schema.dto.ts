import { IsEnum, IsInt, IsObject, IsOptional, IsUUID, Min } from 'class-validator';
import { AnalyticsSchemaStatus } from '@adverse/database';

export class CreateAnalyticsSchemaDto {
  @IsUUID() streamId!: string;
  @IsInt() @Min(1) version!: number;
  @IsObject() jsonSchema!: Record<string, unknown>;
  @IsOptional() @IsEnum(AnalyticsSchemaStatus) status?: AnalyticsSchemaStatus;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
