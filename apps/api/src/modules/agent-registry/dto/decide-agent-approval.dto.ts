import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DecideAgentApprovalDto {
  @IsOptional() @IsString() @MaxLength(2000) reason?: string;
  @IsOptional() @IsString() @MaxLength(128) payloadHash?: string;
}
