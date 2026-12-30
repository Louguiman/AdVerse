import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('sponsorship_invoices')
export class SponsorshipInvoice extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'campaign_id', type: 'uuid' }) campaignId!: string;
  @Column({ name: 'invoice_number', type: 'varchar' }) invoiceNumber!: string;
  @Column({ name: 'amount', type: 'numeric' }) amount!: string;
  @Column({ name: 'currency', type: 'char' }) currency!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
  @Column({ name: 'issued_at', type: 'timestamptz', nullable: true }) issuedAt!: Date | null;
  @Column({ name: 'due_at', type: 'timestamptz', nullable: true }) dueAt!: Date | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true }) paidAt!: Date | null;
  @Column({ name: 'metadata', type: 'jsonb' }) metadata!: Record<string, unknown>;
}
