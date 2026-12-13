import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentResourceStatus, AgentToolRiskLevel } from '../../enums/database.enums';

@Entity('agent_tool_definitions')
@Index('uq_agent_tool_definitions_workspace_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_agent_tool_definitions_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_tool_definitions_workspace_status', ['workspaceId', 'status'])
export class AgentToolDefinition extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 120 })
  key!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'risk_level', type: 'enum', enum: AgentToolRiskLevel, default: AgentToolRiskLevel.MEDIUM })
  riskLevel!: AgentToolRiskLevel;

  @Column({ name: 'requires_approval', type: 'boolean', default: true })
  requiresApproval!: boolean;

  @Column({ name: 'input_schema', type: 'jsonb', default: () => "'{}'::jsonb" })
  inputSchema!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;

  @Column({ type: 'enum', enum: AgentResourceStatus, default: AgentResourceStatus.ACTIVE })
  status!: AgentResourceStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
