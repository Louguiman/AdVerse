import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { BillingDunningStatus } from '../../enums/database.enums';

@Entity('billing_dunning_states')
@Index('uq_billing_dunning_states_invoice', ['workspaceId', 'invoiceId'], { unique: true })
export class BillingDunningState extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'invoice_id', type: 'uuid' }) invoiceId!: string;
  @Column({ type: 'enum', enum: BillingDunningStatus, enumName: 'billing_dunning_status_enum', default: BillingDunningStatus.RETRYING }) status!: BillingDunningStatus;
  @Column({ type: 'integer', default: 1 }) stage!: number;
  @Column({ type: 'integer', default: 0 }) attempts!: number;
  @Column({ name: 'max_attempts', type: 'integer', default: 3 }) maxAttempts!: number;
  @Column({ name: 'next_retry_at', type: 'timestamptz', nullable: true }) nextRetryAt!: Date | null;
  @Column({ name: 'last_error', type: 'text', nullable: true }) lastError!: string | null;
  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
