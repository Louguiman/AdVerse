import { IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreateAgentDefinitionDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_-]*$/) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
