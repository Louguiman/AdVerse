import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { TenantPlanStatus } from '../../enums/database.enums';

@Entity('tenant_plans')
export class TenantPlan extends BaseEntity {
  @Column({ type: 'varchar', length: 60 }) key!: string;
  @Column({ type: 'varchar', length: 120 }) name!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ type: 'enum', enum: TenantPlanStatus, enumName: 'tenant_plan_status_enum', default: TenantPlanStatus.ACTIVE }) status!: TenantPlanStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) limits!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
