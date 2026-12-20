import { IsBoolean, IsEnum, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { SupportTicketPriority, SupportTicketStatus } from '@adverse/database';

export class CreateSupportTicketDto {
  @IsString() @MaxLength(100) @Matches(/^[a-z0-9][a-z0-9_.-]{1,99}$/)
  key!: string;

  @IsString() @MaxLength(200) subject!: string;

  @IsOptional() @IsEnum(SupportTicketPriority) priority?: SupportTicketPriority;

  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class AddSupportMessageDto {
  @IsString() @MinLength(1) body!: string;

  @IsOptional() @IsBoolean() internal?: boolean;
}

export class UpdateSupportTicketDto {
  @IsOptional() @IsEnum(SupportTicketStatus) status?: SupportTicketStatus;

  @IsOptional() @IsUUID() assigneeId?: string;
}
