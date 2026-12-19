import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AffiliateSettlementStatus } from '../../enums/database.enums';

@Entity('affiliate_payouts')
@Index('uq_affiliate_payouts_provider_tx', ['workspaceId', 'providerKey', 'providerTxId'], { unique: true })
@Index('idx_affiliate_payouts_status', ['workspaceId', 'status'])
export class AffiliatePayout extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'account_id', type: 'uuid' }) accountId!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'provider_tx_id', type: 'varchar', length: 160 }) providerTxId!: string;
  @Column({ type: 'numeric', precision: 20, scale: 4 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ type: 'enum', enum: AffiliateSettlementStatus, enumName: 'affiliate_settlement_status_enum', default: AffiliateSettlementStatus.PENDING }) status!: AffiliateSettlementStatus;
  @Column({ name: 'period_start', type: 'timestamptz' }) periodStart!: Date;
  @Column({ name: 'period_end', type: 'timestamptz' }) periodEnd!: Date;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true }) processedAt!: Date | null;
}
