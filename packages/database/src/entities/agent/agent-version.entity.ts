import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentVersionStatus } from '../../enums/database.enums';

@Entity('agent_versions')
@Index('uq_agent_versions_definition_version', ['workspaceId', 'agentDefinitionId', 'version'], { unique: true })
@Index('uq_agent_versions_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_versions_definition_status', ['workspaceId', 'agentDefinitionId', 'status'])
export class AgentVersion extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'agent_definition_id', type: 'uuid' })
  agentDefinitionId!: string;

  @Column({ type: 'integer' })
  version!: number;

  @Column({ type: 'enum', enum: AgentVersionStatus, default: AgentVersionStatus.DRAFT })
  status!: AgentVersionStatus;

  @Column({ name: 'model_policy_id', type: 'uuid', nullable: true })
  modelPolicyId!: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config!: Record<string, unknown>;

  @Column({ type: 'text' })
  objective!: string;

  @Column({ type: 'text' })
  instructions!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  inputSchema!: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  outputSchema!: Record<string, unknown>;

  @Column({ name: 'tool_keys', type: 'jsonb', default: () => "'[]'::jsonb" })
  toolKeys!: string[];

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  definition!: Record<string, unknown>;

  @Column({ name: 'validation_errors', type: 'jsonb', nullable: true })
  validationErrors!: Record<string, unknown> | null;

  @Column({ name: 'checksum', type: 'varchar', length: 64, nullable: true })
  checksum!: string | null;

  @Column({ type: 'text', nullable: true })
  changelog!: string | null;

  @Column({ name: 'validated_at', type: 'timestamptz', nullable: true })
  validatedAt!: Date | null;

  @Column({ name: 'activated_at', type: 'timestamptz', nullable: true })
  activatedAt!: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
