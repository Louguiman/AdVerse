import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MemberStatus } from '@adverse/database';

export class InviteWorkspaceMemberDto {
  @IsEmail() @MaxLength(320) email!: string;

  @IsUUID() roleId!: string;

  @IsOptional() @IsInt() @Min(1) @Max(30) expiresInDays?: number;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class AcceptInvitationDto {
  @IsUUID() workspaceId!: string;

  @IsUUID() invitationId!: string;

  @IsString() @MinLength(32) @MaxLength(128) token!: string;
}

export class SetMemberRoleDto {
  @IsUUID() roleId!: string;
}

export class SetMemberStatusDto {
  @IsEnum(MemberStatus) status!: MemberStatus;
}

export class CreateWorkspaceRoleDto {
  @IsString() @MaxLength(60) @Matches(/^[a-z0-9][a-z0-9_.-]{1,59}$/)
  key!: string;

  @IsString() @MaxLength(100) name!: string;

  @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(80, { each: true })
  permissions!: string[];
}

export class UpdateWorkspaceRoleDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(80, { each: true })
  permissions?: string[];
}
