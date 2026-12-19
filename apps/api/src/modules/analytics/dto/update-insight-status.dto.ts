import { IsEnum } from 'class-validator';
import { AnalyticsInsightStatus } from '@adverse/database';

export class UpdateInsightStatusDto {
  @IsEnum(AnalyticsInsightStatus) status!: AnalyticsInsightStatus;
}
