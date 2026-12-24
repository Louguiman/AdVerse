import { IsEnum, IsOptional } from 'class-validator';
import { AnalyticsIngestionJobStatus } from '@adverse/database';
import { PaginationQueryDto } from '../../../common/pagination/pagination.dto';

export class ListIngestionJobsDto extends PaginationQueryDto {
  @IsOptional() @IsEnum(AnalyticsIngestionJobStatus) status?: AnalyticsIngestionJobStatus;
}
