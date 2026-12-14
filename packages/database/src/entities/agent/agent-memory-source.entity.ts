import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('agent_memory_sources')
@Index('uq_agent_memory_sources_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_memory_sources_item', ['workspaceId', 'itemId'])
export class AgentMemorySource extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'item_id', type: 'uuid' }) itemId!: string;
  @Column({ name: 'source_type', type: 'varchar', length: 60 }) sourceType!: string;
  @Column({ name: 'source_id', type: 'varchar', length: 120, nullable: true }) sourceId!: string | null;
  @Column({ type: 'text', nullable: true }) uri!: string | null;
  @Column({ type: 'varchar', length: 160, nullable: true }) label!: string | null;
  @Column({ name: 'content_hash', type: 'varchar', length: 64 }) contentHash!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
