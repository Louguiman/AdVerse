import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('asset_builds')
@Index('uq_asset_builds_version', ['workspaceId', 'assetId', 'version'], { unique: true })
@Index('uq_asset_builds_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_asset_builds_asset_created', ['workspaceId', 'assetId', 'createdAt'])
export class AssetBuild {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'asset_id', type: 'uuid' })
  assetId!: string;

  @Column({ name: 'publication_id', type: 'uuid' })
  publicationId!: string;

  @Column({ type: 'integer' })
  version!: number;

  @Column({ type: 'varchar', length: 30, default: 'succeeded' })
  status!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  artifact!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
