import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../base.entity';

@Entity('agent_ops_policies')
@Index('uq_agent_ops_policies_workspace', ['workspaceId'], { unique: true })
@Index('uq_agent_ops_policies_id_workspace', ['workspaceId', 'id'], { unique: true })
export class AgentOpsPolicy extends BaseEntity {
  @Column({ name: 'workspace_id', type: 'uuid' }) workspaceId!: string;
  @Column({ name: 'runtime_enabled', type: 'boolean', default: true }) runtimeEnabled!: boolean;
  @Column({ name: 'workspace_kill_switch', type: 'boolean', default: false }) workspaceKillSwitch!: boolean;
  @Column({ name: 'agent_kill_switches', type: 'jsonb', default: () => "'{}'::jsonb" }) agentKillSwitches!: Record<string, boolean>;
  @Column({ name: 'provider_kill_switches', type: 'jsonb', default: () => "'{}'::jsonb" }) providerKillSwitches!: Record<string, boolean>;
  @Column({ name: 'daily_cost_limit_micros_usd', type: 'numeric', precision: 20, scale: 0, nullable: true }) dailyCostLimitMicrosUsd!: string | null;
  @Column({ name: 'provider_daily_cost_limits_micros_usd', type: 'jsonb', default: () => "'{}'::jsonb" }) providerDailyCostLimitsMicrosUsd!: Record<string, string>;
  @Column({ name: 'max_cost_per_run_micros_usd', type: 'numeric', precision: 20, scale: 0, nullable: true }) maxCostPerRunMicrosUsd!: string | null;
  @Column({ name: 'max_concurrent_runs', type: 'int', nullable: true }) maxConcurrentRuns!: number | null;
  @Column({ name: 'updated_by', type: 'uuid', nullable: true }) updatedBy!: string | null;
}
