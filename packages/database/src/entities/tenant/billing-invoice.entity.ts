import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { BillingInvoiceStatus } from '../../enums/database.enums';

@Entity('billing_invoices')
@Index('uq_billing_invoices_workspace_number', ['workspaceId', 'number'], { unique: true })
@Index('idx_billing_invoices_workspace_status', ['workspaceId', 'status', 'createdAt'])
@Index('uq_billing_invoices_provider_id', ['providerKey', 'providerInvoiceId'], { unique: true })
export class BillingInvoice extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'account_id', type: 'uuid' }) accountId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'provider_invoice_id', type: 'varchar', length: 255, nullable: true }) providerInvoiceId!: string | null;
  @Column({ type: 'varchar', length: 80 }) number!: string;
  @Column({ type: 'enum', enum: BillingInvoiceStatus, enumName: 'billing_invoice_status_enum', default: BillingInvoiceStatus.DRAFT }) status!: BillingInvoiceStatus;
  @Column({ type: 'varchar', length: 3, default: 'USD' }) currency!: string;
  @Column({ type: 'numeric', precision: 24, scale: 6, default: '0' }) subtotal!: string;
  @Column({ type: 'numeric', precision: 24, scale: 6, default: '0' }) tax!: string;
  @Column({ type: 'numeric', precision: 24, scale: 6, default: '0' }) total!: string;
  @Column({ name: 'amount_paid', type: 'numeric', precision: 24, scale: 6, default: '0' }) amountPaid!: string;
  @Column({ name: 'amount_due', type: 'numeric', precision: 24, scale: 6, default: '0' }) amountDue!: string;
  @Column({ name: 'plan_key', type: 'varchar', length: 60, nullable: true }) planKey!: string | null;
  @Column({ name: 'period_start', type: 'timestamptz', nullable: true }) periodStart!: Date | null;
  @Column({ name: 'period_end', type: 'timestamptz', nullable: true }) periodEnd!: Date | null;
  @Column({ name: 'due_at', type: 'timestamptz', nullable: true }) dueAt!: Date | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true }) paidAt!: Date | null;
  @Column({ name: 'voided_at', type: 'timestamptz', nullable: true }) voidedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
