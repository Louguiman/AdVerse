import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AgentOpsPolicy, AuditLog, withWorkspaceContext } from '@adverse/database';
import {
  AgentOpsPolicySnapshot,
  evaluateAgentOpsRun,
} from '@adverse/agent-policy';
import { UpdateAgentOpsPolicyDto } from './dto/update-agent-ops-policy.dto';

interface UsageRow {
  provider: string | null;
  cost: string | null;
}

function defaultPolicy(): AgentOpsPolicySnapshot {
  return {
    runtimeEnabled: true,
    workspaceKillSwitch: false,
    agentKillSwitches: {},
    providerKillSwitches: {},
    dailyCostLimitMicrosUsd: null,
    providerDailyCostLimitsMicrosUsd: {},
    maxCostPerRunMicrosUsd: null,
    maxConcurrentRuns: null,
  };
}

function booleanMap(value: unknown, field: string): Record<string, boolean> | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${field} must be an object of boolean flags`);
  }
  const result: Record<string, boolean> = {};
  for (const [key, enabled] of Object.entries(value)) {
    if (typeof enabled !== 'boolean') throw new BadRequestException(`${field}.${key} must be a boolean`);
    result[key] = enabled;
  }
  return result;
}

function microsMap(value: unknown, field: string): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException(`${field} must be an object of micro-USD amounts`);
  }
  const result: Record<string, string> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (typeof amount !== 'string' || !/^\d{1,20}$/.test(amount)) {
      throw new BadRequestException(`${field}.${key} must be a non-negative integer string`);
    }
    result[key] = amount;
  }
  return result;
}

function normalizePolicy(policy: AgentOpsPolicy | null): AgentOpsPolicySnapshot {
  if (!policy) return defaultPolicy();
  return {
    runtimeEnabled: policy.runtimeEnabled,
    workspaceKillSwitch: policy.workspaceKillSwitch,
    agentKillSwitches: booleanMap(policy.agentKillSwitches, 'agentKillSwitches') ?? {},
    providerKillSwitches: booleanMap(policy.providerKillSwitches, 'providerKillSwitches') ?? {},
    dailyCostLimitMicrosUsd: policy.dailyCostLimitMicrosUsd,
    providerDailyCostLimitsMicrosUsd: microsMap(policy.providerDailyCostLimitsMicrosUsd, 'providerDailyCostLimitsMicrosUsd') ?? {},
    maxCostPerRunMicrosUsd: policy.maxCostPerRunMicrosUsd,
    maxConcurrentRuns: policy.maxConcurrentRuns,
  };
}

@Injectable()
export class AgentOpsService {
  constructor(private readonly dataSource: DataSource) {}

  async getPolicy(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const policy = await manager.getRepository(AgentOpsPolicy).findOne({ where: { workspaceId } });
      return normalizePolicy(policy);
    });
  }

  async upsertPolicy(workspaceId: string, dto: UpdateAgentOpsPolicyDto, actorId?: string) {
    const agentKillSwitches = booleanMap(dto.agentKillSwitches, 'agentKillSwitches');
    const providerKillSwitches = booleanMap(dto.providerKillSwitches, 'providerKillSwitches');
    const providerDailyCostLimitsMicrosUsd = microsMap(
      dto.providerDailyCostLimitsMicrosUsd,
      'providerDailyCostLimitsMicrosUsd',
    );
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(AgentOpsPolicy);
      const policy = await repo.findOne({ where: { workspaceId } }) ?? repo.create({
        workspaceId,
        runtimeEnabled: true,
        workspaceKillSwitch: false,
        agentKillSwitches: {},
        providerKillSwitches: {},
        dailyCostLimitMicrosUsd: null,
        providerDailyCostLimitsMicrosUsd: {},
        maxCostPerRunMicrosUsd: null,
        maxConcurrentRuns: null,
      });
      if (dto.runtimeEnabled !== undefined) policy.runtimeEnabled = dto.runtimeEnabled;
      if (dto.workspaceKillSwitch !== undefined) policy.workspaceKillSwitch = dto.workspaceKillSwitch;
      if (agentKillSwitches !== undefined) policy.agentKillSwitches = agentKillSwitches;
      if (providerKillSwitches !== undefined) policy.providerKillSwitches = providerKillSwitches;
      if (dto.dailyCostLimitMicrosUsd !== undefined) policy.dailyCostLimitMicrosUsd = dto.dailyCostLimitMicrosUsd;
      if (providerDailyCostLimitsMicrosUsd !== undefined) policy.providerDailyCostLimitsMicrosUsd = providerDailyCostLimitsMicrosUsd;
      if (dto.maxCostPerRunMicrosUsd !== undefined) policy.maxCostPerRunMicrosUsd = dto.maxCostPerRunMicrosUsd;
      if (dto.maxConcurrentRuns !== undefined) policy.maxConcurrentRuns = dto.maxConcurrentRuns;
      policy.updatedBy = actorId ?? null;
      const saved = await repo.save(policy);
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_ops_policy.updated',
        resourceType: 'agent_ops_policy',
        resourceId: saved.id,
        metadata: {
          runtimeEnabled: saved.runtimeEnabled,
          workspaceKillSwitch: saved.workspaceKillSwitch,
          dailyCostLimitMicrosUsd: saved.dailyCostLimitMicrosUsd ?? 'unlimited',
          maxConcurrentRuns: saved.maxConcurrentRuns ?? 0,
        },
      });
      return normalizePolicy(saved);
    });
  }

  async usage(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => this.readUsage(manager, workspaceId));
  }

  async evaluateRun(workspaceId: string, agentId: string, provider?: string | null) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const policyRow = await manager.getRepository(AgentOpsPolicy).findOne({ where: { workspaceId } });
      const policy = normalizePolicy(policyRow);
      const usage = await this.readUsage(manager, workspaceId);
      const providerSpend = BigInt(usage.byProviderMicrosUsd[provider ?? 'unknown'] ?? '0');
      const decision = evaluateAgentOpsRun({
        policy,
        agentId,
        provider: provider ?? null,
        dailySpendMicrosUsd: BigInt(usage.totalMicrosUsd),
        providerSpendMicrosUsd: providerSpend,
      });
      return { ...decision, policy, usage };
    });
  }

  private async readUsage(manager: EntityManager, workspaceId: string) {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const rows = await manager.query(
      `SELECT provider, cost_micros_usd::text AS cost FROM agent_run_usage
       WHERE workspace_id = $1 AND created_at >= $2`,
      [workspaceId, dayStart],
    ) as UsageRow[];
    let total = 0n;
    const byProvider: Record<string, string> = {};
    for (const row of rows) {
      const cost = BigInt(row.cost ?? '0');
      const provider = String(row.provider ?? 'unknown');
      total += cost;
      byProvider[provider] = (BigInt(byProvider[provider] ?? '0') + cost).toString();
    }
    return {
      dayStart: dayStart.toISOString(),
      totalMicrosUsd: total.toString(),
      byProviderMicrosUsd: byProvider,
    };
  }
}
