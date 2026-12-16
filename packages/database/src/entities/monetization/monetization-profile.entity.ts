import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { MonetizationChannelStatus } from '../../enums/database.enums';

@Entity('monetization_profiles')
@Index('uq_monetization_profiles_id_workspace', ['workspaceId', 'id'], { unique: true })
export class MonetizationProfile extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'varchar', length: 80 }) key!: string;
  @Column({ type: 'varchar', length: 160 }) name!: string;
  @Column({ type: 'enum', enum: MonetizationChannelStatus, enumName: 'monetization_channel_status_enum', default: MonetizationChannelStatus.DRAFT }) status!: MonetizationChannelStatus;
  @Column({ name: 'scoring_version', type: 'varchar', length: 40, default: 'v1' }) scoringVersion!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) config!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
