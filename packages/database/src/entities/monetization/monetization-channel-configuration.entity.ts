import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelStatus } from '../../enums/database.enums';

@Entity('monetization_channel_configurations')
@Index('uq_monetization_channel_configs_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_monetization_channel_configs_workspace_channel', ['workspaceId', 'channelId', 'version'])
export class MonetizationChannelConfiguration extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'channel_id', type: 'uuid' }) channelId!: string;
  @Column({ name: 'provider_account_id', type: 'uuid', nullable: true }) providerAccountId!: string | null;
  @Column({ type: 'int', default: 1 }) version!: number;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
}
