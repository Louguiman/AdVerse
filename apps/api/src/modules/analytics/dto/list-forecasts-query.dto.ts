import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AnalyticsForecastScenario } from '@adverse/database';

export class ListForecastsQueryDto {
  @IsOptional() @IsUUID() assetId?: string;
  @IsOptional() @IsString() @MaxLength(80) metricKey?: string;
  @IsOptional() @IsEnum(AnalyticsForecastScenario) scenario?: AnalyticsForecastScenario;
}
