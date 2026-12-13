import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentPromptStatus } from '../../enums/database.enums';

@Entity('agent_prompts')
@Index('uq_agent_prompts_version_key', ['workspaceId', 'agentVersionId', 'key'], { unique: true })
@Index('idx_agent_prompts_version', ['workspaceId', 'agentVersionId'])
export class AgentPrompt extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'agent_version_id', type: 'uuid' })
  agentVersionId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'enum', enum: AgentPromptStatus, default: AgentPromptStatus.DRAFT })
  status!: AgentPromptStatus;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  variables!: Record<string, unknown>;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
