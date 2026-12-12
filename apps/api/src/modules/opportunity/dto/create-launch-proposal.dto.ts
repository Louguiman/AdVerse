import { IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
export class CreateLaunchProposalDto {
  @IsUUID() portfolioId!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @MaxLength(140) slug!: string;
  @IsOptional() @IsObject() plan?: Record<string, unknown>;
}
