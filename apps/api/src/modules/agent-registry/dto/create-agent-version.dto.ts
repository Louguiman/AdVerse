import { IsObject, IsOptional, IsString, MaxLength, IsUUID } from 'class-validator';

export class CreateAgentVersionDto {
  @IsOptional() @IsString() @MaxLength(1000) objective?: string;
  @IsOptional() @IsString() @MaxLength(10000) instructions?: string;
  @IsOptional() @IsObject() inputSchema?: Record<string, unknown>;
  @IsOptional() @IsObject() outputSchema?: Record<string, unknown>;
  @IsOptional() @IsUUID() modelPolicyId?: string;
  @IsOptional() toolKeys?: string[];
  @IsOptional() @IsObject() definition?: Record<string, unknown>;
  @IsOptional() @IsString() changelog?: string;
}
