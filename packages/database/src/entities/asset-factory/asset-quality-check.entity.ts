import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('asset_quality_checks')
@Index('uq_asset_quality_checks_key', ['workspaceId', 'assetId', 'checkKey'], { unique: true })
@Index('uq_asset_quality_checks_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_quality_checks_asset_status', ['workspaceId', 'assetId', 'status'])
export class AssetQualityCheck extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ name: 'check_key', type: 'varchar', length: 80 })
  checkKey!: string;

  @Column({ type: 'varchar', length: 40 })
  category!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: string;

  @Column({ type: 'varchar', length: 20, default: 'blocking' })
  severity!: string;

  @Column({ type: 'text', nullable: true })
  message!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  details!: Record<string, unknown>;

  @Column({ name: 'checked_by', type: 'uuid', nullable: true })
  checkedBy!: string | null;

  @Column({ name: 'checked_at', type: 'timestamptz', default: () => 'now()' })
  checkedAt!: Date;
}
