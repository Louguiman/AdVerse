import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateInvestigationDto {
  @IsIn(['open', 'in_progress', 'concluded']) status!: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @IsOptional() @IsString() @MaxLength(2000) outcome?: string;
}
