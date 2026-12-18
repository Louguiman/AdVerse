import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelStatus, MonetizationPlacementPolicyStatus } from '../../enums/database.enums';

@Entity('monetization_placements')
@Index('uq_monetization_placements_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_monetization_placements_workspace_asset_status', ['workspaceId', 'assetId', 'status'])
export class MonetizationPlacement extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'asset_id', type: 'uuid' }) assetId!: string;
  @Column({ name: 'channel_id', type: 'uuid' }) channelId!: string;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ name: 'provider_key', type: 'varchar', length: 80, nullable: true }) providerKey!: string | null;
  @Column({ type: 'varchar', length: 120 }) slot!: string;
  @Column({ type: 'varchar', length: 60, default: 'banner' }) format!: string;
  @Column({ type: 'varchar', length: 60, default: 'inline' }) position!: string;
  @Column({ name: 'reporting_unit', type: 'varchar', length: 80, nullable: true }) reportingUnit!: string | null;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ name: 'requires_consent', type: 'boolean', default: true }) requiresConsent!: boolean;
  @Column({ name: 'policy_status', type: 'enum', enum: MonetizationPlacementPolicyStatus, enumName: 'monetization_placement_policy_status_enum', default: MonetizationPlacementPolicyStatus.UNKNOWN }) policyStatus!: MonetizationPlacementPolicyStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
