import { IsEnum, IsOptional } from 'class-validator';
import { ExperimentStatus } from '@adverse/database';

export class ListExperimentsQueryDto {
  @IsOptional() @IsEnum(ExperimentStatus) status?: ExperimentStatus;
}
