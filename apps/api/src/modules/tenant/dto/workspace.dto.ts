import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { WorkspaceType } from '@adverse/database';

export class CreateWorkspaceDto {
  @IsString() @MaxLength(120) name!: string;

  @IsString() @MaxLength(100) @Matches(/^[a-z0-9][a-z0-9-]{1,99}$/)
  slug!: string;

  @IsOptional() @IsEnum(WorkspaceType) type?: WorkspaceType;

  @IsOptional() @IsUUID() organizationId?: string;

  @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class UpdateWorkspaceDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;

  @IsOptional() @IsObject() settings?: Record<string, unknown>;

  @IsOptional() @IsBoolean() archived?: boolean;
}
