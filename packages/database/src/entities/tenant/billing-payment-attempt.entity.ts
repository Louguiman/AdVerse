import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { BillingPaymentStatus } from '../../enums/database.enums';

@Entity('billing_payment_attempts')
@Index('idx_billing_payment_attempts_invoice', ['workspaceId', 'invoiceId', 'attemptedAt'])
export class BillingPaymentAttempt extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'invoice_id', type: 'uuid' }) invoiceId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ type: 'enum', enum: BillingPaymentStatus, enumName: 'billing_payment_status_enum', default: BillingPaymentStatus.PENDING }) status!: BillingPaymentStatus;
  @Column({ type: 'numeric', precision: 24, scale: 6 }) amount!: string;
  @Column({ name: 'provider_payment_id', type: 'varchar', length: 255, nullable: true }) providerPaymentId!: string | null;
  @Column({ name: 'failure_code', type: 'varchar', length: 80, nullable: true }) failureCode!: string | null;
  @Column({ name: 'failure_message', type: 'text', nullable: true }) failureMessage!: string | null;
  @Column({ name: 'attempted_at', type: 'timestamptz', default: () => 'now()' }) attemptedAt!: Date;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
