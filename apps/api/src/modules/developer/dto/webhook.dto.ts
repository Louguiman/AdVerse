import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { WebhookDeliveryStatus, WebhookEndpointStatus } from '@adverse/database';
import { PaginationQueryDto } from '../../../common/pagination/pagination.dto';

export class CreateWebhookEndpointDto {
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(2048) url!: string;
  @IsString() @MaxLength(255) @Matches(/^(env:[A-Z][A-Z0-9_]*|file:\/[A-Za-z0-9._/-]+)$/) secretRef!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(150, { each: true })
  events!: string[];
}

export class UpdateWebhookEndpointDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(2048) url?: string;
  @IsOptional() @IsString() @MaxLength(255) @Matches(/^(env:[A-Z][A-Z0-9_]*|file:\/[A-Za-z0-9._/-]+)$/) secretRef?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(150, { each: true })
  events?: string[];
  @IsOptional() @IsEnum(WebhookEndpointStatus) status?: WebhookEndpointStatus;
}

export class ListWebhookDeliveriesDto extends PaginationQueryDto {
  @IsOptional() @IsUUID() endpointId?: string;
  @IsOptional() @IsEnum(WebhookDeliveryStatus) status?: WebhookDeliveryStatus;
}
