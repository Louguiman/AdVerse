import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelKind, MonetizationChannelStatus } from '../../enums/database.enums';

@Entity('monetization_channels')
@Index('uq_monetization_channels_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_monetization_channels_workspace_asset', ['workspaceId', 'assetId'])
export class MonetizationChannel extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: MonetizationChannelKind, enumName: 'monetization_channel_kind_enum' }) kind!: MonetizationChannelKind;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ name: 'provider_key', type: 'varchar', length: 80, nullable: true }) providerKey!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
