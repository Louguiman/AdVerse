import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('agent_memory_versions')
@Index('uq_agent_memory_versions_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_agent_memory_versions_item_version', ['workspaceId', 'itemId', 'version'], { unique: true })
export class AgentMemoryVersion extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'item_id', type: 'uuid' }) itemId!: string;
  @Column({ type: 'int' }) version!: number;
  @Column({ type: 'varchar', length: 30 }) kind!: string;
  @Column({ type: 'text' }) content!: string;
  @Column({ name: 'content_hash', type: 'varchar', length: 64 }) contentHash!: string;
  @Column({ type: 'varchar', length: 30 }) sensitivity!: string;
  @Column({ type: 'numeric', precision: 6, scale: 5, default: '0.50000' }) confidence!: string;
  @Column({ name: 'freshness_at', type: 'timestamptz', nullable: true }) freshnessAt!: Date | null;
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) provenance!: Record<string, unknown>;
  @Column({ name: 'changed_by', type: 'uuid', nullable: true }) changedBy!: string | null;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
