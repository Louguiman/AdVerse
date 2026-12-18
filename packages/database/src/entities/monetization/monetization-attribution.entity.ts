import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { Asset } from '../asset.entity';
import { Workspace } from '../workspace.entity';
import { MonetizationAttributionStatus } from '../../enums/database.enums';
import { MonetizationChannel } from './monetization-channel.entity';
import { MonetizationEvent } from './monetization-event.entity';
import { MonetizationPlacement } from './monetization-placement.entity';

@Entity('monetization_attributions')
@Index('uq_monetization_attributions_key', ['workspaceId', 'attributionKey'], { unique: true })
@Index('idx_monetization_attributions_event', ['workspaceId', 'eventId'])
@Index('idx_monetization_attributions_asset_status', ['workspaceId', 'assetId', 'status'])
export class MonetizationAttribution extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @ManyToOne(() => Workspace, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: Workspace;

  @Column({ name: 'event_id', type: 'uuid' }) eventId!: string;
  @ManyToOne(() => MonetizationEvent, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'event_id' })
  event!: MonetizationEvent;

  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @ManyToOne(() => Asset, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn([
    { name: 'workspace_id', referencedColumnName: 'workspaceId' },
    { name: 'asset_id', referencedColumnName: 'id' },
  ])
  asset!: Asset | null;

  @Column({ name: 'channel_id', type: 'uuid', nullable: true }) channelId!: string | null;
  @ManyToOne(() => MonetizationChannel, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn([
    { name: 'workspace_id', referencedColumnName: 'workspaceId' },
    { name: 'channel_id', referencedColumnName: 'id' },
  ])
  channel!: MonetizationChannel | null;

  @Column({ name: 'placement_id', type: 'uuid', nullable: true }) placementId!: string | null;
  @ManyToOne(() => MonetizationPlacement, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn([
    { name: 'workspace_id', referencedColumnName: 'workspaceId' },
    { name: 'placement_id', referencedColumnName: 'id' },
  ])
  placement!: MonetizationPlacement | null;

  @Column({ name: 'attribution_key', type: 'varchar', length: 180 }) attributionKey!: string;
  @Column({ name: 'attribution_type', type: 'varchar', length: 40, default: 'direct' }) attributionType!: string;
  @Column({ type: 'numeric', precision: 20, scale: 4, default: 0 }) amount!: string;
  @Column({ type: 'varchar', length: 3, default: 'XXX' }) currency!: string;
  @Column({ type: 'numeric', precision: 5, scale: 4, default: 1 }) confidence!: string;
  @Column({ type: 'enum', enum: MonetizationAttributionStatus, enumName: 'monetization_attribution_status_enum', default: MonetizationAttributionStatus.PENDING }) status!: MonetizationAttributionStatus;
  @Column({ type: 'varchar', length: 60, default: 'event' }) source!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true }) postedAt!: Date | null;
}
