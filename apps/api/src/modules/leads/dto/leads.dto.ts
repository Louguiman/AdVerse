import { IsDateString, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateRecipientDto {
  @IsString() @MaxLength(255) email!: string;
  @IsOptional() @IsString() @MaxLength(160) name?: string;
  @IsOptional() @IsString() @MaxLength(60) phone?: string;
  @IsOptional() @IsIn(['none', 'granted', 'withdrawn']) consentStatus?: string;
  @IsOptional() @IsString() @MaxLength(120) consentSource?: string;
  @IsOptional() @IsDateString() consentAt?: string;
  @IsOptional() @IsDateString() consentExpiresAt?: string;
  @IsDateString() retentionUntil!: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class RecipientConsentDto {
  @IsIn(['granted', 'withdrawn']) consentStatus!: string;
  @IsOptional() @IsString() @MaxLength(120) consentSource?: string;
  @IsOptional() @IsDateString() consentExpiresAt?: string;
}

export class CreateLeadEventDto {
  @IsUUID() recipientId!: string;
  @IsIn(['form_submit', 'newsletter', 'contact', 'inbound']) eventType!: string;
  @IsOptional() @IsString() @Matches(/^https?:\/\/.{1,990}$/) sourceUrl?: string;
  @IsOptional() @IsString() @MaxLength(120) campaignRef?: string;
  @IsOptional() @IsObject() payload?: Record<string, unknown>;
  @IsOptional() @IsDateString() occurredAt?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}

export class LeadTransitionDto {
  @IsIn(['validated', 'qualified', 'accepted', 'rejected', 'disputed']) status!: string;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class ResolveDisputeDto {
  @IsIn(['upheld', 'rejected']) status!: string;
  @IsOptional() @IsString() @MaxLength(1000) resolutionNote?: string;
}
