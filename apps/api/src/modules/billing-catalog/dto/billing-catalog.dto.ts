import { IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, MaxLength, Min, Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';

@ValidatorConstraint()
class IsAbsent implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return value === undefined; }
  defaultMessage(): string { return 'prohibited field'; }
}

export class CreateBillingCatalogDto {
  @IsIn(['property_monetization', 'saas_billing']) catalogKind!: string;
  @IsString() @Matches(/^[a-z][a-z0-9_-]{1,99}$/) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CatalogStatusDto {
  @IsIn(['active', 'archived']) status!: string;
}

export class CreateBillingPlanDto {
  @IsString() catalogId!: string;
  @IsString() @Matches(/^[a-z][a-z0-9_-]{1,99}$/) key!: string;
  @IsString() @MaxLength(160) name!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class PlanStatusDto {
  @IsIn(['active', 'archived']) status!: string;
}

export class CreateBillingPriceDto {
  @IsString() planId!: string;
  @IsString() @Matches(/^[a-z][a-z0-9_-]{1,99}$/) key!: string;
  @IsString() @Matches(/^\d+(\.\d{1,2})?$/) amount!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsIn(['one_time', 'monthly', 'yearly']) billingInterval!: string;
}

export class CreateBillingSubscriptionDto {
  @IsString() planId!: string;
  @IsString() priceId!: string;
  @IsOptional() @IsString() billingAccountId?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class SubscriptionStatusDto {
  @IsIn(['active', 'past_due', 'cancelled']) status!: string;
}

export class CreateEntitlementDto {
  @IsString() @Matches(/^[a-z][a-z0-9_.-]{1,99}$/) featureKey!: string;
  @IsOptional() @IsInt() @Min(0) limitValue?: number;
}

export class CreateUsageRecordDto {
  @IsString() subscriptionId!: string;
  @IsString() @Matches(/^[a-z][a-z0-9_.-]{1,99}$/) featureKey!: string;
  @IsInt() @Min(1) quantity!: number;
  @IsDateString() periodStart!: string;
  @IsDateString() periodEnd!: string;
  @IsString() @Matches(/^[A-Za-z0-9][A-Za-z0-9._:-]{1,159}$/) idempotencyKey!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class CreateBillingRefundDto {
  @IsString() billingInvoiceId!: string;
  @IsString() @Matches(/^\d+(\.\d{1,2})?$/) amount!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsString() @MaxLength(500) reason!: string;
}

export class CreateMarketplaceFlowDto {
  @IsOptional() @Validate(IsAbsent) custody?: unknown;
  @IsOptional() @Validate(IsAbsent) escrow?: unknown;
  @IsOptional() @Validate(IsAbsent) storedValue?: unknown;
  @IsOptional() @Validate(IsAbsent) stored_value?: unknown;
  @IsString() @Matches(/^[a-z][a-z0-9_-]{1,79}$/) providerKey!: string;
  @IsString() @MaxLength(255) licenseRef!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
