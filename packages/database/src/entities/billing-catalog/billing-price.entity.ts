import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('billing_prices')
export class BillingPrice extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'plan_id', type: 'uuid' }) planId!: string;
  @Column({ name: 'key', type: 'varchar' }) key!: string;
  @Column({ name: 'amount', type: 'numeric' }) amount!: string;
  @Column({ name: 'currency', type: 'char' }) currency!: string;
  @Column({ name: 'billing_interval', type: 'varchar' }) billingInterval!: string;
  @Column({ name: 'status', type: 'varchar' }) status!: string;
}
