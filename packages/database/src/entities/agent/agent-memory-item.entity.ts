import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

export const AGENT_MEMORY_KINDS = ['fact', 'evidence', 'instruction'] as const;
export const AGENT_MEMORY_SENSITIVITIES = ['public', 'internal', 'confidential', 'restricted'] as const;
export const AGENT_MEMORY_STATUSES = ['active', 'archived', 'superseded'] as const;

@Entity('agent_memory_items')
@Index('uq_agent_memory_items_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_memory_items_workspace_status', ['workspaceId', 'status', 'createdAt'])
export class AgentMemoryItem extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ type: 'varchar', length: 160 }) key!: string;
  @Column({ type: 'varchar', length: 30, default: 'fact' }) kind!: string;
  @Column({ type: 'text' }) content!: string;
  @Column({ type: 'varchar', length: 30, default: 'internal' }) sensitivity!: string;
  @Column({ name: 'asset_type', type: 'varchar', length: 40, nullable: true }) assetType!: string | null;
  @Column({ name: 'asset_id', type: 'uuid', nullable: true }) assetId!: string | null;
  @Column({ type: 'numeric', precision: 6, scale: 5, default: '0.50000' }) confidence!: string;
  @Column({ name: 'freshness_at', type: 'timestamptz', nullable: true }) freshnessAt!: Date | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ type: 'varchar', length: 30, default: 'active' }) status!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) provenance!: Record<string, unknown>;
  @Column({ name: 'content_hash', type: 'varchar', length: 64 }) contentHash!: string;
  @Column({ name: 'created_by', type: 'uuid', nullable: true }) createdBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
