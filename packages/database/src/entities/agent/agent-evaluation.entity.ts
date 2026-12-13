import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';
import { AgentEvaluationStatus } from '../../enums/database.enums';

@Entity('agent_evaluations')
@Index('idx_agent_evaluations_version', ['workspaceId', 'agentVersionId', 'createdAt'])
export class AgentEvaluation extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ name: 'agent_definition_id', type: 'uuid', nullable: true })
  agentDefinitionId!: string | null;

  @Column({ name: 'agent_version_id', type: 'uuid' })
  agentVersionId!: string;

  @Column({ name: 'dataset_key', type: 'varchar', length: 120, nullable: true })
  datasetKey!: string | null;

  @Column({ type: 'enum', enum: AgentEvaluationStatus, default: AgentEvaluationStatus.PENDING })
  status!: AgentEvaluationStatus;

  @Column({ type: 'numeric', precision: 10, scale: 4, nullable: true })
  score!: string | null;

  @Column({ type: 'boolean', nullable: true })
  passed!: boolean | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  results!: Record<string, unknown>;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;
}
