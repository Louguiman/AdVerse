import { IsIn, IsObject, IsOptional } from 'class-validator';

export class CreateDataExportDto {
  @IsOptional() @IsIn(['json']) format?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
