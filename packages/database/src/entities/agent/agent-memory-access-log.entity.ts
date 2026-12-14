import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('agent_memory_access_logs')
@Index('idx_agent_memory_access_workspace_created', ['workspaceId', 'createdAt'])
@Index('idx_agent_memory_access_item', ['workspaceId', 'itemId'])
export class AgentMemoryAccessLog {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'item_id', type: 'uuid', nullable: true }) itemId!: string | null;
  @Column({ name: 'actor_id', type: 'uuid', nullable: true }) actorId!: string | null;
  @Column({ name: 'agent_id', type: 'uuid', nullable: true }) agentId!: string | null;
  @Column({ name: 'run_id', type: 'uuid', nullable: true }) runId!: string | null;
  @Column({ type: 'varchar', length: 60 }) action!: string;
  @Column({ type: 'varchar', length: 30 }) decision!: string;
  @Column({ type: 'varchar', length: 160, nullable: true }) reason!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt!: Date;
}
