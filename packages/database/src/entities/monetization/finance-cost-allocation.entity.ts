import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { FinanceCostAllocationStatus } from '../../enums/database.enums';

@Entity('finance_cost_allocations')
@Index('uq_finance_cost_allocations_version', ['workspaceId', 'key', 'version'], { unique: true })
@Index('idx_finance_cost_allocations_lookup', ['workspaceId', 'key'])
export class FinanceCostAllocation extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'integer' }) version!: number;
  @Column({ name: 'period_start', type: 'timestamptz' }) periodStart!: Date;
  @Column({ name: 'period_end', type: 'timestamptz' }) periodEnd!: Date;
  @Column({ type: 'numeric', precision: 20, scale: 4 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ name: 'allocation_basis', type: 'varchar', length: 40, default: 'even' }) allocationBasis!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'enum', enum: FinanceCostAllocationStatus, enumName: 'finance_cost_allocation_status_enum', default: FinanceCostAllocationStatus.DRAFT }) status!: FinanceCostAllocationStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true }) approvedAt!: Date | null;
}
