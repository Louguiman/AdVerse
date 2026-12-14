import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

export const AGENT_MEMORY_EMBEDDING_MODEL = 'local-hash-v1';

@Entity('agent_memory_embeddings')
@Index('uq_agent_memory_embeddings_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('uq_agent_memory_embeddings_item_version_model', ['workspaceId', 'itemId', 'version', 'model'], { unique: true })
export class AgentMemoryEmbedding extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'item_id', type: 'uuid' }) itemId!: string;
  @Column({ type: 'int' }) version!: number;
  @Column({ type: 'varchar', length: 80 }) model!: string;
  @Column({ type: 'int' }) dimensions!: number;
  @Column({ type: 'vector', length: 1536 }) embedding!: number[];
  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true }) deletedAt!: Date | null;
}
