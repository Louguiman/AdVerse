import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AffiliateSettlementStatus } from '../../enums/database.enums';

@Entity('affiliate_conversions')
@Index('uq_affiliate_conversions_provider_tx', ['workspaceId', 'providerKey', 'providerTxId'], { unique: true })
@Index('idx_affiliate_conversions_status_occurred', ['workspaceId', 'status', 'occurredAt'])
export class AffiliateConversion extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'link_id', type: 'uuid' }) linkId!: string;
  @Column({ name: 'click_id', type: 'uuid', nullable: true }) clickId!: string | null;
  @Column({ name: 'provider_key', type: 'varchar', length: 80 }) providerKey!: string;
  @Column({ name: 'provider_tx_id', type: 'varchar', length: 160 }) providerTxId!: string;
  @Column({ type: 'numeric', precision: 20, scale: 4 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ type: 'enum', enum: AffiliateSettlementStatus, enumName: 'affiliate_settlement_status_enum', default: AffiliateSettlementStatus.PENDING }) status!: AffiliateSettlementStatus;
  @Column({ name: 'occurred_at', type: 'timestamptz', default: () => 'now()' }) occurredAt!: Date;
  @Column({ name: 'raw_payload', type: 'jsonb', default: () => "'{}'::jsonb" }) rawPayload!: Record<string, unknown>;
  @Column({ name: 'normalized_payload', type: 'jsonb', default: () => "'{}'::jsonb" }) normalizedPayload!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true }) processedAt!: Date | null;
}
