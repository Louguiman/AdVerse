import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { WebhookDeliveryStatus, WebhookEndpointStatus } from '@adverse/database';

export class CreateWebhookEndpointDto {
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(2048) url!: string;
  @IsString() @MaxLength(255) @Matches(/^env:[A-Z][A-Z0-9_]*$/) secretRef!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(150, { each: true })
  events!: string[];
}

export class UpdateWebhookEndpointDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(2048) url?: string;
  @IsOptional() @IsString() @MaxLength(255) @Matches(/^env:[A-Z][A-Z0-9_]*$/) secretRef?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsString({ each: true }) @MaxLength(150, { each: true })
  events?: string[];
  @IsOptional() @IsEnum(WebhookEndpointStatus) status?: WebhookEndpointStatus;
}

export class ListWebhookDeliveriesDto {
  @IsOptional() @IsUUID() endpointId?: string;
  @IsOptional() @IsEnum(WebhookDeliveryStatus) status?: WebhookDeliveryStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}
