import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateAgentApprovalDto {
  @IsString() @MaxLength(120) actionType!: string;
  @IsString() @MaxLength(80) resourceType!: string;
  @IsOptional() @IsString() @MaxLength(120) resourceId?: string;
  @IsOptional() @IsString() @MaxLength(20) riskLevel?: string;
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
  @IsObject() payload!: Record<string, unknown>;
  @IsOptional() @IsString() @MaxLength(80) runId?: string;
  @IsOptional() @IsString() @MaxLength(80) toolCallId?: string;
  @IsOptional() @IsString() @MaxLength(40) expiresInMinutes?: string;
}
