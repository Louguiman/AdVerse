import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('plan_entitlements')
@Index('uq_plan_entitlements_plan_key', ['planId', 'key'], { unique: true })
export class PlanEntitlement extends BaseEntity {
  @Column({ name: 'plan_id', type: 'uuid' }) planId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'numeric', precision: 24, scale: 6 }) value!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
