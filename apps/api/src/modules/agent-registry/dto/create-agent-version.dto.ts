import { IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateAgentVersionDto {
  @IsOptional() @IsUUID() modelPolicyId?: string;
  @IsOptional() @IsObject() config?: Record<string, unknown>;
  @IsOptional() @IsString() changelog?: string;
}
