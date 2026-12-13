import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('agent_run_usage')
@Index('uq_agent_run_usage_id_workspace', ['workspaceId', 'id'], { unique: true })
@Index('idx_agent_run_usage_run', ['workspaceId', 'runId'])
export class AgentRunUsage extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'run_id', type: 'uuid' }) runId!: string;
  @Column({ name: 'step_id', type: 'uuid', nullable: true }) stepId!: string | null;
  @Column({ type: 'varchar', length: 40 }) provider!: string;
  @Column({ type: 'varchar', length: 160, nullable: true }) model!: string | null;
  @Column({ name: 'input_tokens', type: 'int', default: 0 }) inputTokens!: number;
  @Column({ name: 'output_tokens', type: 'int', default: 0 }) outputTokens!: number;
  @Column({ name: 'cost_micros_usd', type: 'bigint', default: 0 }) costMicrosUsd!: string;
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" }) metadata!: Record<string, unknown>;
}
