import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AffiliateSettlementStatus } from '../../enums/database.enums';

@Entity('affiliate_commissions')
@Index('uq_affiliate_commissions_conversion', ['workspaceId', 'conversionId'], { unique: true })
@Index('idx_affiliate_commissions_status', ['workspaceId', 'status'])
export class AffiliateCommission extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'conversion_id', type: 'uuid' }) conversionId!: string;
  @Column({ type: 'numeric', precision: 20, scale: 4 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ type: 'numeric', precision: 7, scale: 4, default: 0 }) rate!: string;
  @Column({ type: 'enum', enum: AffiliateSettlementStatus, enumName: 'affiliate_settlement_status_enum', default: AffiliateSettlementStatus.PENDING }) status!: AffiliateSettlementStatus;
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true }) approvedAt!: Date | null;
  @Column({ name: 'reversed_at', type: 'timestamptz', nullable: true }) reversedAt!: Date | null;
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true }) paidAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
