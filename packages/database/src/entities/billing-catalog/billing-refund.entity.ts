import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_refunds')
export class BillingRefund extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'billing_invoice_id', type: 'uuid' }) billingInvoiceId!: string;
  @Column({ name: 'amount', type: 'numeric' }) amount!: string;
  @Column({ name: 'currency', type: 'char' }) currency!: string;
  @Column({ name: 'reason', type: 'varchar' }) reason!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
