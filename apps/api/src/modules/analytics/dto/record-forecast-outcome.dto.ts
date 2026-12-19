import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class RecordForecastOutcomeDto {
  @IsString() @Matches(/^-?\d+(?:\.\d+)?$/) actualValue!: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
