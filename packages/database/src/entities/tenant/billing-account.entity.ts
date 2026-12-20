import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { BillingAccountStatus } from '../../enums/database.enums';

@Entity('billing_accounts')
@Index('uq_billing_accounts_workspace', ['workspaceId'], { unique: true })
export class BillingAccount extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80, default: 'manual' }) providerKey!: string;
  @Column({ name: 'external_customer_id', type: 'varchar', length: 255, nullable: true }) externalCustomerId!: string | null;
  @Column({ name: 'billing_email', type: 'varchar', length: 320, nullable: true }) billingEmail!: string | null;
  @Column({ type: 'varchar', length: 3, default: 'USD' }) currency!: string;
  @Column({ type: 'enum', enum: BillingAccountStatus, enumName: 'billing_account_status_enum', default: BillingAccountStatus.ACTIVE }) status!: BillingAccountStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
