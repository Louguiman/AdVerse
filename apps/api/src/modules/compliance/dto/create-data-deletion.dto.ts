import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDataDeletionDto {
  @IsString() @MinLength(1) @MaxLength(100) confirmWorkspaceSlug!: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class RejectDataDeletionDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}
