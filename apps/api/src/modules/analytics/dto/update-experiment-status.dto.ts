import { IsEnum } from 'class-validator';
import { ExperimentStatus } from '@adverse/database';

export class UpdateExperimentStatusDto {
  @IsEnum(ExperimentStatus) status!: ExperimentStatus;
}
