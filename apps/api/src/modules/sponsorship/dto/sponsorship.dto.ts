import { IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumberString, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateAdvertiserDto {
  @IsString() @MaxLength(160) name!: string;
  @IsString() @Matches(/^[a-z0-9][a-z0-9-]{1,119}$/) slug!: string;
  @IsOptional() @IsString() @MaxLength(255) contactEmail?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class AdvertiserStatusDto {
  @IsIn(['draft', 'active', 'archived']) status!: string;
}

export class CreateCampaignDto {
  @IsString() advertiserId!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @Matches(/^[a-z0-9][a-z0-9-]{1,119}$/) slug!: string;
  @IsOptional() @IsNumberString() @Matches(/^\d+(\.\d{1,2})?$/) budgetAmount?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CampaignStatusDto {
  @IsIn(['active', 'paused', 'completed', 'cancelled']) status!: string;
}

export class CreatePlacementDto {
  @IsString() campaignId!: string;
  @IsOptional() @IsString() assetId?: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @Matches(/^[a-z0-9][a-z0-9_-]{0,99}$/) slotKey!: string;
  @IsIn(['banner', 'native', 'sponsored_post', 'video']) format!: string;
  @IsOptional() @IsNumberString() @Matches(/^\d+(\.\d{1,2})?$/) rateAmount?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsIn(['draft', 'available']) status?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class PlacementStatusDto {
  @IsIn(['available', 'booked', 'delivered', 'cancelled']) status!: string;
}

export class CreateCreativeDto {
  @IsString() campaignId!: string;
  @IsOptional() @IsString() placementId?: string;
  @IsString() @MaxLength(160) name!: string;
  @IsString() @Matches(/^https?:\/\/.{1,990}$/) assetUrl!: string;
  @IsIn(['banner', 'native', 'sponsored_post', 'video']) format!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class ReviewCreativeDto {
  @IsIn(['approved', 'rejected']) status!: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CreateDeliveryDto {
  @IsString() placementId!: string;
  @IsString() creativeId!: string;
  @IsOptional() @IsDateString() deliveredAt?: string;
  @IsOptional() @IsInt() @Min(0) impressions?: number;
  @IsOptional() @IsInt() @Min(0) clicks?: number;
  @IsOptional() @IsObject() proof?: Record<string, unknown>;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class DeliveryStatusDto {
  @IsIn(['delivered', 'verified', 'disputed']) status!: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CreateInvoiceDto {
  @IsString() campaignId!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._-]{1,79}$/) invoiceNumber!: string;
  @IsNumberString() @Matches(/^\d+(\.\d{1,2})?$/) amount!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class InvoiceStatusDto {
  @IsIn(['issued', 'paid', 'void']) status!: string;
}
