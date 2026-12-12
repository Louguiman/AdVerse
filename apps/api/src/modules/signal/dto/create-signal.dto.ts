import { IsEnum, IsISO8601, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { SignalType } from '@adverse/database';

export class CreateSignalDto {
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsUUID() topicId?: string;
  @IsEnum(SignalType) signalType!: SignalType;
  @IsString() @MaxLength(255) title!: string;
  @IsOptional() @IsString() @MaxLength(255) externalRef?: string;
  @IsISO8601() observedAt!: string;
  @IsOptional() @IsObject() payload?: Record<string, unknown>;
}
