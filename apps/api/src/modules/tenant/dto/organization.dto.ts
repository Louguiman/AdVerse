import { IsEmail, IsEnum, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OrganizationRole } from '@adverse/database';

export class CreateOrganizationDto {
  @IsString() @MaxLength(80) @Matches(/^[a-z0-9][a-z0-9_.-]{1,79}$/)
  key!: string;

  @IsString() @MaxLength(160) name!: string;

  @IsString() @MaxLength(100) @Matches(/^[a-z0-9][a-z0-9-]{1,99}$/)
  slug!: string;

  @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class AddOrganizationMemberDto {
  @IsEmail() @MaxLength(320) email!: string;

  @IsOptional() @IsEnum(OrganizationRole) role?: OrganizationRole;
}
