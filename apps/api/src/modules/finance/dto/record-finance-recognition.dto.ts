import { IsDateString, IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { FinanceRecognitionStatus } from '@adverse/database';

export class RecordFinanceRecognitionDto {
  @IsEnum(FinanceRecognitionStatus) toStatus!: FinanceRecognitionStatus;
  @IsOptional() @IsString() @MaxLength(180) eventKey?: string;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
