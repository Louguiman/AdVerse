import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateWorkflowDefinitionDto {
  @IsString() @MaxLength(120) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @IsString() @MaxLength(120) graphKey!: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
}
