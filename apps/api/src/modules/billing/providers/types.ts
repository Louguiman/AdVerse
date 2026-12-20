export type BillingProviderMode = 'internal' | 'external';

export interface BillingProviderDescriptor {
  providerKey: string;
  eligible: boolean;
  mode: BillingProviderMode;
}

export interface BillingProviderInvoiceInput {
  workspaceId: string;
  invoiceId: string;
  number: string;
  currency: string;
  total: string;
}

export interface BillingProviderChargeInput {
  workspaceId: string;
  invoiceId: string;
  amount: string;
  currency: string;
}

export type BillingProviderChargeResult =
  | { status: 'succeeded'; providerPaymentId: string }
  | { status: 'failed'; failureCode: string; failureMessage: string };

export interface BillingProviderAdapter {
  readonly providerKey: string;
  readonly eligible: boolean;
  readonly mode: BillingProviderMode;
  createInvoice(input: BillingProviderInvoiceInput): Promise<{ providerInvoiceId: string }>;
  chargeInvoice(input: BillingProviderChargeInput): Promise<BillingProviderChargeResult>;
}
