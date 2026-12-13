import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentMessageRole } from '../../enums/database.enums';

@Entity('agent_run_messages')
@Index('uq_agent_run_messages_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_run_messages_run_seq', ['workspaceId', 'runId', 'sequence'])
export class AgentRunMessage extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid' }) runId!: string;
  @Column({ name: 'step_id', type: 'uuid', nullable: true }) stepId!: string | null;
  @Column({ type: 'int' }) sequence!: number;
  @Column({ type: 'enum', enum: AgentMessageRole }) role!: AgentMessageRole;
  @Column({ type: 'text', nullable: true }) content!: string | null;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) payload!: Record<string, unknown>;
}
