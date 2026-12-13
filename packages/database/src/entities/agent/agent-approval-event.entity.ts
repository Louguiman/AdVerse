import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('agent_approval_events')
@Index('idx_agent_approval_events_workspace_approval', ['workspaceId', 'approvalId'])
export class AgentApprovalEvent {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'approval_id', type: 'uuid' }) approvalId!: string;
  @Column({ name: 'event_type', type: 'varchar', length: 60 }) eventType!: string;
  @Column({ name: 'actor_id', type: 'uuid', nullable: true }) actorId!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt!: Date;
}
