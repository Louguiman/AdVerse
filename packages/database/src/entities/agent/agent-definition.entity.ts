import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentDefinitionStatus } from '../../enums/database.enums';

@Entity('agent_definitions')
@Index('uq_agent_definitions_workspace_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_agent_definitions_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_definitions_workspace_status', ['workspaceId', 'status'])
export class AgentDefinition extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  category!: string | null;

  @Column({ type: 'enum', enum: AgentDefinitionStatus, default: AgentDefinitionStatus.DRAFT })
  status!: AgentDefinitionStatus;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata!: Record<string, unknown>;

  @Column({ name: 'current_version_id', type: 'uuid', nullable: true })
  currentVersionId!: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
