import { randomUUID } from 'node:crypto';
import type { BillingProviderAdapter, BillingProviderChargeInput, BillingProviderChargeResult, BillingProviderInvoiceInput } from './types';

export class ManualBillingProvider implements BillingProviderAdapter {
  readonly providerKey = 'manual';
  readonly eligible = true;
  readonly mode = 'internal' as const;

  async createInvoice(input: BillingProviderInvoiceInput): Promise<{ providerInvoiceId: string }> {
    return { providerInvoiceId: `manual-invoice-${input.invoiceId}` };
  }

  async chargeInvoice(input: BillingProviderChargeInput): Promise<BillingProviderChargeResult> {
    return { status: 'succeeded', providerPaymentId: `manual-payment-${input.invoiceId}-${randomUUID()}` };
  }
}
