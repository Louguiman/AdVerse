import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_entitlements')
export class BillingEntitlement extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'subscription_id', type: 'uuid' }) subscriptionId!: string;
  @Column({ name: 'feature_key', type: 'varchar' }) featureKey!: string;
  @Column({ name: 'limit_value', type: 'integer', nullable: true }) limitValue!: number | null;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
}
