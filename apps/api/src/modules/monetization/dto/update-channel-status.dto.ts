import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MonetizationChannelStatus } from '@adverse/database';

export class UpdateChannelStatusDto {
  @IsEnum(MonetizationChannelStatus) status!: MonetizationChannelStatus;
  @IsOptional() @IsUUID() approvedAssessmentId?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
