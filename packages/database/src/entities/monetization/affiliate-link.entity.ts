import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelStatus } from '../../enums/database.enums';

@Entity('affiliate_links')
@Index('uq_affiliate_links_token', ['workspaceId', 'token'], { unique: true })
@Index('uq_affiliate_links_key', ['workspaceId', 'key'], { unique: true })
@Index('idx_affiliate_links_asset_status', ['workspaceId', 'assetId', 'status'])
export class AffiliateLink extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'campaign_id', type: 'uuid' }) campaignId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 120 }) token!: string;
  @Column({ name: 'destination_url', type: 'text' }) destinationUrl!: string;
  @Column({ name: 'disclosure_text', type: 'varchar', length: 240 }) disclosureText!: string;
  @Column({ name: 'requires_disclosure', type: 'boolean', default: true }) requiresDisclosure!: boolean;
  @Column({ type: 'varchar', length: 120, default: 'nofollow sponsored' }) rel!: string;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
