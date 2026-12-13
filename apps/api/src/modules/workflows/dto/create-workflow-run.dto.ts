import { IsObject, IsOptional } from 'class-validator';

export class CreateWorkflowRunDto {
  @IsOptional() @IsObject() input?: Record<string, unknown>;
}
