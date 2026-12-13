import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentResourceStatus } from '../../enums/database.enums';

@Entity('agent_model_policies')
@Index('uq_agent_model_policies_workspace_key', ['workspaceId', 'key'], { unique: true })
@Index('uq_agent_model_policies_id_workspace', ['workspaceId', 'id'], { unique: true })
export class AgentModelPolicy extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 80 })
  key!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ type: 'varchar', length: 60 })
  provider!: string;

  @Column({ type: 'varchar', length: 120 })
  model!: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  parameters!: Record<string, unknown>;

  @Column({ name: 'max_input_tokens', type: 'integer', nullable: true })
  maxInputTokens!: number | null;

  @Column({ name: 'max_output_tokens', type: 'integer', nullable: true })
  maxOutputTokens!: number | null;

  @Column({ name: 'max_cost_per_run', type: 'numeric', precision: 18, scale: 6, nullable: true })
  maxCostPerRun!: string | null;

  @Column({ name: 'currency_code', type: 'char', length: 3, default: 'USD' })
  currencyCode!: string;

  @Column({ type: 'enum', enum: AgentResourceStatus, default: AgentResourceStatus.ACTIVE })
  status!: AgentResourceStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
