import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_invoice_lines')
@Index('idx_billing_invoice_lines_invoice', ['workspaceId', 'invoiceId', 'createdAt'])
export class BillingInvoiceLine extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'invoice_id', type: 'uuid' }) invoiceId!: string;
  @Column({ type: 'varchar', length: 240 }) description!: string;
  @Column({ type: 'integer', default: 1 }) quantity!: number;
  @Column({ name: 'unit_amount', type: 'numeric', precision: 24, scale: 6 }) unitAmount!: string;
  @Column({ type: 'numeric', precision: 24, scale: 6 }) amount!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
