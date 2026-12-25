import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import {
  AgentDefinition,
  AgentVersion,
  AgentToolDefinition,
  AgentModelPolicy,
  AgentPrompt,
  AgentEvaluation,
  AgentDefinitionStatus,
  AgentVersionStatus,
  AgentPromptStatus,
  AgentToolRiskLevel,
  AgentResourceStatus,
  AgentEvaluationStatus,
  AuditLog,
  OutboxEvent,
  AgentRun,
  AgentToolCall,
  AgentApproval,
  AgentApprovalEvent,
  AgentApprovalStatus,
  withWorkspaceContext,
} from '@adverse/database';
import { AgentRunStatus } from '@adverse/database';
import { validateAgentVersion } from './validation';
import { bestPassingEvaluationScore, isPassingEvaluation, parseEvaluationScore } from '@adverse/agent-domain';
import { assessUntrustedText, canExecuteToolNow, defaultApprovalExpiryMinutes, evaluateActivationPolicy } from '@adverse/agent-policy';
import { getApiEnv } from '../../config/env';
import { CreateAgentDefinitionDto } from './dto/create-agent-definition.dto';
import { CreateAgentVersionDto } from './dto/create-agent-version.dto';
import { CreateAgentEvaluationDto } from './dto/create-agent-evaluation.dto';
import { UpdateAgentEvaluationResultDto } from './dto/update-agent-evaluation-result.dto';
import { CreateAgentToolDto } from './dto/create-agent-tool.dto';
import { CreateAgentModelPolicyDto } from './dto/create-agent-model-policy.dto';
import { CreateAgentPromptDto } from './dto/create-agent-prompt.dto';
import { AgentOpsService } from '../agent-ops/agent-ops.service';

@Injectable()
export class AgentRegistryService {
  constructor(private readonly dataSource: DataSource, private readonly agentOps: AgentOpsService) {}

  async listDefinitions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentDefinition).find({ order: { createdAt: 'DESC' } }),
    );
  }

  async createDefinition(workspaceId: string, dto: CreateAgentDefinitionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const defRepo = m.getRepository(AgentDefinition);
      const existing = await defRepo.findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new BadRequestException('Agent definition key already exists');

      const definition = await defRepo.save({
          workspaceId,
          key: dto.key,
          name: dto.name,
          description: (dto.description ?? null) as any,
          category: (dto.category ?? 'general') as any,
          status: (dto.status ?? AgentDefinitionStatus.DRAFT) as AgentDefinitionStatus,
          createdBy: actorId ?? null,
        });


      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_definition.created',
        resourceType: 'agent_definition',
        resourceId: definition.id,
        metadata: { key: definition.key } as any,
      });
      await m.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'agent.created',
        aggregateType: 'agent_definition',
        aggregateId: definition.id,
        payload: { agentDefinitionId: definition.id, key: definition.key },
      });
      return definition;
    });
  }

  async getDefinition(workspaceId: string, agentId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const definition = await m.getRepository(AgentDefinition).findOne({ where: { id: agentId, workspaceId } as any });
      if (!definition) throw new NotFoundException('Agent definition not found');
      const versions = await m.getRepository(AgentVersion).find({
        where: { workspaceId, agentDefinitionId: agentId } as any,
        order: { version: 'DESC', createdAt: 'DESC' },
        take: 50,
      });
      return { definition, versions };
    });
  }

  async createVersion(workspaceId: string, agentId: string, dto: CreateAgentVersionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const definition = await m.getRepository(AgentDefinition).findOne({ where: { id: agentId, workspaceId } as any });
      if (!definition) throw new NotFoundException('Agent definition not found');
      const latest = await m.getRepository(AgentVersion).findOne({
        where: { workspaceId, agentDefinitionId: agentId } as any,
        order: { version: 'DESC' },
      });
      const version = (latest?.version ?? 0) + 1;
      return this.createVersionLocked(m, workspaceId, agentId, version, dto, actorId);
    });
  }

  private async createVersionLocked(m: any, workspaceId: string, agentId: string, version: number, dto: CreateAgentVersionDto, actorId?: string) {
    const versionRow = await m.getRepository(AgentVersion).save({
        workspaceId,
        agentDefinitionId: agentId,
        version,
        status: AgentVersionStatus.DRAFT,
        objective: dto.objective,
        instructions: dto.instructions,
        inputSchema: dto.inputSchema ?? {},
        outputSchema: dto.outputSchema ?? {},
        modelPolicyId: dto.modelPolicyId,
        toolKeys: dto.toolKeys ?? [],
        definition: dto.definition ?? {},
        changelog: dto.changelog ?? null,
        createdBy: actorId ?? null,
      });

    await m.getRepository(AuditLog).insert({
      workspaceId,
      actorId: actorId ?? null,
      action: 'agent_version.created',
      resourceType: 'agent_version',
      resourceId: versionRow.id,
      metadata: { agentDefinitionId: agentId, version } as any,
    });
    await m.getRepository(OutboxEvent).insert({
      workspaceId,
      eventType: 'agent.version_created',
      aggregateType: 'agent_version',
      aggregateId: versionRow.id,
      payload: { agentDefinitionId: agentId, agentVersionId: versionRow.id, version },
    });
    return versionRow;
  }

  async validateVersion(workspaceId: string, agentId: string, versionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await m.getRepository(AgentVersion).findOne({
        where: { id: versionId, agentDefinitionId: agentId, workspaceId } as any,
      });
      if (!version) throw new NotFoundException('Agent version not found');

      const prompt = await m.getRepository(AgentPrompt).findOne({ where: { workspaceId, agentVersionId: version.id, status: AgentPromptStatus.ACTIVE } as any });
      if (!prompt) throw new BadRequestException('Agent version requires an active prompt before validation');

      version.status = AgentVersionStatus.VALIDATED;
      version.validationErrors = null;
      version.validatedAt = new Date();
      await m.getRepository(AgentVersion).save(version);
      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_version.validated',
        resourceType: 'agent_version',
        resourceId: version.id,
        metadata: { valid: true, errors: [] } as any,
      });
      return { id: version.id, status: version.status, valid: true, errors: [] };
    });
  }

  async activateVersion(workspaceId: string, agentId: string, versionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const definition = await m.getRepository(AgentDefinition).findOne({ where: { id: agentId, workspaceId } as any });
      if (!definition) throw new NotFoundException('Agent definition not found');

      const version = await m.getRepository(AgentVersion).findOne({
        where: { id: versionId, agentDefinitionId: agentId, workspaceId } as any,
      });
      if (!version) throw new NotFoundException('Agent version not found');

      const activePromptCount = await m.getRepository(AgentPrompt).count({
        where: { workspaceId, agentVersionId: version.id, status: AgentPromptStatus.ACTIVE } as any,
      });
      const env = getApiEnv();
      const evaluations = await m.getRepository(AgentEvaluation).find({ where: { workspaceId, agentVersionId: version.id } as any });
      const minimumScore = env.agentActivationRequireEvaluation ? env.agentActivationMinScore : 0;
      const passingEvaluations = evaluations.filter((evaluation) =>
        isPassingEvaluation(
          { status: String((evaluation as any).status), score: (evaluation as any).score as string | null, passed: (evaluation as any).passed as boolean | null },
          minimumScore,
        ),
      );
      const decision = evaluateActivationPolicy(
        {
          versionStatus: String(version.status),
          activePromptCount,
          passingEvaluationCount: passingEvaluations.length,
          bestPassingScore: bestPassingEvaluationScore(
            evaluations.map((evaluation) => ({ status: String((evaluation as any).status), score: (evaluation as any).score as string | null, passed: (evaluation as any).passed as boolean | null })),
            minimumScore,
          ),
        },
        { requirePassingEvaluation: env.agentActivationRequireEvaluation, minimumScore },
      );
      if (!decision.allowed) {
        const messages: Record<string, string> = {
          VERSION_NOT_VALIDATED: 'Only validated versions can be activated',
          ACTIVE_PROMPT_REQUIRED: 'Agent version requires an active prompt before activation',
          PASSING_EVALUATION_REQUIRED: 'Activated versions require a passing evaluation',
          EVALUATION_BELOW_MINIMUM_SCORE: `Activated versions require a passing evaluation with score >= ${minimumScore.toFixed(2)}`,
        };
        throw new BadRequestException(messages[decision.reason ?? 'PASSING_EVALUATION_REQUIRED']);
      }

      await m.getRepository(AgentVersion).update(
        { workspaceId, agentDefinitionId: agentId, status: AgentVersionStatus.ACTIVE } as any,
        { status: AgentVersionStatus.DEPRECATED },
      );
      version.status = AgentVersionStatus.ACTIVE;
      version.activatedAt = new Date();
      await m.getRepository(AgentVersion).save(version);

      definition.status = AgentDefinitionStatus.ACTIVE;
      definition.currentVersionId = version.id;
      await m.getRepository(AgentDefinition).save(definition);

      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent.activated',
        resourceType: 'agent_definition',
        resourceId: agentId,
        metadata: { agentVersionId: version.id, version: version.version } as any,
      });
      await m.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'agent.activated',
        aggregateType: 'agent_definition',
        aggregateId: agentId,
        payload: { agentDefinitionId: agentId, agentVersionId: version.id, version: version.version },
      });
      return definition;
    });
  }

  async listEvaluations(workspaceId: string, agentId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentEvaluation).find({
        where: agentId ? { workspaceId, agentDefinitionId: agentId } as any : { workspaceId } as any,
        order: { createdAt: 'DESC' },
        take: 50,
      }),
);
  }

  async listVersions(workspaceId: string, agentId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentVersion).find({ where: { workspaceId, agentDefinitionId: agentId } as any, order: { version: 'ASC', createdAt: 'ASC' } }),
    );
  }

  async listPromptsForVersion(workspaceId: string, versionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentPrompt).find({ where: { workspaceId, agentVersionId: versionId } as any, order: { createdAt: 'ASC' } }),
    );
  }

  async createPrompt(workspaceId: string, versionId: string, dto: CreateAgentPromptDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await m.getRepository(AgentVersion).findOne({ where: { id: versionId, workspaceId } as any });
      if (!version) throw new NotFoundException('Agent version not found');
      const row = await m.getRepository(AgentPrompt).save({
        workspaceId,
        agentVersionId: versionId,
        key: dto.key,
        content: dto.content,
        variables: dto.variables ?? {},
        status: (dto.status ?? AgentPromptStatus.DRAFT) as AgentPromptStatus,
        createdBy: actorId ?? null,
      } as any);
      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_prompt.created',
        resourceType: 'agent_prompt',
        resourceId: row.id,
        metadata: { agentVersionId: versionId, key: dto.key } as any,
      });
      return row;
    });
  }

  async listEvaluationsForVersion(workspaceId: string, versionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentEvaluation).find({ where: { workspaceId, agentVersionId: versionId } as any, order: { createdAt: 'DESC' } }),
    );
  }

  async updateEvaluationResult(workspaceId: string, versionId: string, evaluationId: string, dto: UpdateAgentEvaluationResultDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const evaluation = await m.getRepository(AgentEvaluation).findOne({ where: { id: evaluationId, workspaceId, agentVersionId: versionId } as any });
      if (!evaluation) throw new NotFoundException('Evaluation not found');
      if (dto.status !== undefined) {
        const allowed = new Set<string>(Object.values(AgentEvaluationStatus));
        if (!allowed.has(dto.status)) throw new BadRequestException(`Invalid evaluation status: ${dto.status}`);
        evaluation.status = dto.status as AgentEvaluationStatus;
      }
      if (dto.score !== undefined) {
        const score = parseEvaluationScore(dto.score);
        if (score === null || score < 0 || score > 1) throw new BadRequestException('Evaluation score must be between 0 and 1');
        evaluation.score = score.toFixed(4);
      }
      if (evaluation.status === AgentEvaluationStatus.PASSED || evaluation.status === AgentEvaluationStatus.FAILED) {
        const score = parseEvaluationScore(evaluation.score as string | null);
        if (evaluation.status === AgentEvaluationStatus.PASSED && (score === null || score < 0 || score > 1)) {
          throw new BadRequestException('Passing evaluation requires a numeric score between 0 and 1');
        }
        evaluation.passed = evaluation.status === AgentEvaluationStatus.PASSED;
        evaluation.finishedAt = new Date();
      } else {
        evaluation.passed = null;
        evaluation.finishedAt = null;
      }
      await m.getRepository(AgentEvaluation).save(evaluation);
      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_evaluation.result',
        resourceType: 'agent_evaluation',
        resourceId: evaluation.id,
        metadata: { agentVersionId: versionId, status: evaluation.status, score: evaluation.score } as any,
      });
      return evaluation;
    });
  }

  async createEvaluationForVersion(workspaceId: string, versionId: string, dto: CreateAgentEvaluationDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await m.getRepository(AgentVersion).findOne({ where: { id: versionId, workspaceId } as any });
      if (!version) throw new NotFoundException('Agent version not found');
      const status = (dto.status ?? AgentEvaluationStatus.PENDING) as AgentEvaluationStatus;
      const row = await m.getRepository(AgentEvaluation).save({
        workspaceId,
        agentDefinitionId: version.agentDefinitionId,
        agentVersionId: versionId,
        datasetKey: dto.datasetKey,
        status,
        score: dto.score ?? null,
        metrics: dto.metrics ?? {},
        results: dto.results ?? {},
        evaluatedBy: null,
        evaluatedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_evaluation.created',
        resourceType: 'agent_evaluation',
        resourceId: row.id,
        metadata: { agentVersionId: versionId, datasetKey: dto.datasetKey, status } as any,
      });
      return row;
    });
  }

  async runEvaluation(workspaceId: string, agentId: string, versionId: string, dto: { model?: string; task?: string; input?: string; variables?: Record<string, string | number | boolean>; jsonSchema?: Record<string, unknown> }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await m.getRepository(AgentVersion).findOne({ where: { id: versionId, agentDefinitionId: agentId, workspaceId } as any });
      if (!version) throw new NotFoundException('Agent version not found');
      const prompt = await m.getRepository(AgentPrompt).findOne({ where: { workspaceId, agentVersionId: version.id } as any, order: { createdAt: 'DESC' } });
      const policy = version.modelPolicyId ? await m.getRepository(AgentModelPolicy).findOne({ where: { id: version.modelPolicyId, workspaceId } as any }) : null;

      const { AIGateway, createAdaptersFromEnv, DEFAULT_REGISTRY, InMemoryBudgetGuard } = await import('@adverse/ai-gateway');
      const registry = DEFAULT_REGISTRY;
      const maxCost = policy?.maxCostPerRun ? Math.round(Number(policy.maxCostPerRun) * 1_000_000) : 50_000;
      const gateway = new AIGateway({
        registry,
        adapters: createAdaptersFromEnv(process.env),
        budget: new InMemoryBudgetGuard(BigInt(Math.max(0, maxCost))),
        timeoutMs: 15000,
      });

      const content = (dto.input ?? prompt?.content ?? 'Evaluate agent version.').trim();
      const selected = dto.model ?? policy?.model ?? 'mock-v1';
      const preferred = selected.includes(':') ? selected : `mock:${selected}`;
      const req = {
        model: selected.includes(':') ? selected.split(':').slice(1).join(':') : selected,
        messages: [
          { role: 'system' as const, content: prompt?.content ?? 'You are an evaluation harness. Reply with JSON {"ok":true}.' },
          { role: 'user' as const, content },
        ],
        jsonSchema: dto.jsonSchema,
        metadata: { workspaceId, agentId, versionId, task: dto.task ?? 'agent-evaluation' },
      };

      const row = await m.getRepository(AgentEvaluation).save({
        workspaceId,
        agentDefinitionId: version.agentDefinitionId,
        agentVersionId: versionId,
        datasetKey: dto.task ?? 'manual-run',
        status: AgentEvaluationStatus.RUNNING,
        score: null,
        metrics: {},
        results: { input: content },
        evaluatedBy: actorId ?? null,
        evaluatedAt: new Date(),
      } as any);

      try {
        const result = await gateway.execute(req, { task: dto.task ?? 'agent-evaluation', preferredModels: [preferred] });
        row.status = AgentEvaluationStatus.PASSED;
        row.passed = true;
        row.score = '1.0000';
        row.finishedAt = new Date();
        row.results = { input: content, output: result.response.content, provider: result.response.provider, model: result.response.model, usage: result.response.usage, cost: result.cost, attempts: result.attempts, fallbackUsed: result.fallbackUsed } as any;
      } catch (err: any) {
        row.status = AgentEvaluationStatus.FAILED;
        row.passed = false;
        row.finishedAt = new Date();
        row.results = { input: content, error: err?.message ?? String(err) } as any;
      }

      await m.getRepository(AgentEvaluation).save(row);
      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_evaluation.ran',
        resourceType: 'agent_evaluation',
        resourceId: row.id,
        metadata: { agentVersionId: versionId, status: row.status, datasetKey: row.datasetKey } as any,
      });
      await m.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: row.status === AgentEvaluationStatus.PASSED ? 'agent.evaluation_passed' : 'agent.evaluation_failed',
        aggregateType: 'agent_evaluation',
        aggregateId: row.id,
        payload: { agentDefinitionId: version.agentDefinitionId, agentVersionId: versionId, status: row.status },
      });
      return row;
    });
  }

  async listTools(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentToolDefinition).find({ order: { createdAt: 'DESC' } }),
    );
  }

  async createTool(workspaceId: string, dto: CreateAgentToolDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentToolDefinition);
      const existing = await repo.findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new BadRequestException('Tool key already exists');
      const row = await repo.save({
          workspaceId,
          key: dto.key,
          name: dto.name,
          description: (dto.description ?? null) as any,
          status: (dto.status ?? AgentResourceStatus.ACTIVE) as AgentResourceStatus,
          inputSchema: dto.inputSchema ?? {},
          outputSchema: dto.outputSchema ?? {},
          riskLevel: (dto.riskLevel ?? AgentToolRiskLevel.MEDIUM) as AgentToolRiskLevel,
          requiresApproval: dto.requiresApproval ?? false,
          createdBy: actorId ?? null,
        } as any);

      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_tool.created',
        resourceType: 'agent_tool',
        resourceId: row.id,
        metadata: { key: row.key } as any,
      });
      return row;
    });
  }


  private hashApprovalPayload(payload: Record<string, unknown>): string {
    const normalize = (v: any): any => {
      if (Array.isArray(v)) return v.map(normalize);
      if (v && typeof v === 'object') return Object.keys(v).sort().reduce((acc: any, k) => { acc[k] = normalize(v[k]); return acc; }, {});
      return v;
    };
    return createHash('sha256').update(JSON.stringify(normalize(payload ?? {}))).digest('hex');
  }

  async listApprovals(workspaceId: string, status?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const where: any = {};
      if (status) where.status = status;
      const rows = await m.getRepository(AgentApproval).find({ where, order: { createdAt: 'DESC' } as any, take: 100 });
      const now = Date.now();
      return rows.map((r: any) => (r.status === AgentApprovalStatus.PENDING && r.expiresAt && new Date(r.expiresAt).getTime() < now ? { ...r, status: AgentApprovalStatus.EXPIRED } : r));
    });
  }

  async getApproval(workspaceId: string, approvalId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const row = await m.getRepository(AgentApproval).findOne({ where: { id: approvalId, workspaceId } as any });
      if (!row) throw new NotFoundException('Approval not found');
      if ((row as any).status === AgentApprovalStatus.PENDING && (row as any).expiresAt && new Date((row as any).expiresAt).getTime() < Date.now()) {
        return { ...row, status: AgentApprovalStatus.EXPIRED };
      }
      return row;
    });
  }

  async cancelApproval(workspaceId: string, approvalId: string, actorId?: string, reason?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentApproval);
      const row = await repo.findOne({ where: { id: approvalId, workspaceId } as any });
      if (!row) throw new NotFoundException('Approval not found');
      if (String((row as any).status) !== AgentApprovalStatus.PENDING) throw new BadRequestException('Approval is not pending');
      await repo.update({ id: approvalId, workspaceId } as any, { status: AgentApprovalStatus.CANCELLED, decidedBy: actorId ?? null, decidedAt: new Date(), decisionReason: reason ?? null } as any);
      await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId, eventType: 'cancelled', actorId: actorId ?? null, payload: { reason: reason ?? null } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_approval.cancelled', resourceType: 'agent_approval', resourceId: approvalId, metadata: {} as any } as any);
      return { ...row, status: AgentApprovalStatus.CANCELLED, decidedBy: actorId ?? null, decidedAt: new Date(), decisionReason: reason ?? null };
    });
  }

  async expirePendingApprovals(workspaceId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const rows = await m.getRepository(AgentApproval).find({ where: { status: AgentApprovalStatus.PENDING, workspaceId } as any });
      const now = Date.now();
      let expired = 0;
      for (const row of rows as any[]) {
        if (!row.expiresAt) continue;
        if (new Date(row.expiresAt).getTime() > now) continue;
        await m.getRepository(AgentApproval).update({ id: row.id, workspaceId } as any, { status: AgentApprovalStatus.EXPIRED, decidedAt: new Date(), decisionReason: 'expired by sweep' } as any);
        await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId: row.id, eventType: 'expired', actorId: actorId ?? null, payload: { by: 'sweep' } } as any);
        expired++;
      }
      if (expired > 0) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_approval.expired_sweep', resourceType: 'agent_approval', resourceId: null, metadata: { expired } as any } as any);
      }
      return { expired };
    });
  }

  async createApproval(workspaceId: string, dto: { actionType: string; resourceType: string; resourceId?: string; riskLevel?: string; reason?: string; payload: Record<string, unknown>; runId?: string; toolCallId?: string; expiresInMinutes?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const payload = dto.payload ?? {};
      const payloadHash = this.hashApprovalPayload(payload);
      const riskLevel = dto.riskLevel ?? 'high';
      const expiresInMinutes = dto.expiresInMinutes !== undefined
        ? Number(dto.expiresInMinutes)
        : defaultApprovalExpiryMinutes({ actionType: dto.actionType, riskLevel });
      if (!Number.isFinite(expiresInMinutes) || expiresInMinutes <= 0) throw new BadRequestException('expiresInMinutes must be a positive number');
      const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);
      const row = await m.getRepository(AgentApproval).save({
        workspaceId,
        runId: dto.runId ?? null,
        toolCallId: dto.toolCallId ?? null,
        actionType: dto.actionType,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId ?? null,
        status: AgentApprovalStatus.PENDING,
        riskLevel,
        payload,
        payloadHash,
        reason: dto.reason ?? null,
        requestedBy: actorId ?? null,
        expiresAt,
        metadata: { expiresInMinutes },
      } as any);
      await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId: (row as any).id, eventType: 'requested', actorId: actorId ?? null, payload: { actionType: dto.actionType, payloadHash } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_approval.requested', resourceType: 'agent_approval', resourceId: (row as any).id, metadata: { actionType: dto.actionType, payloadHash } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.approval_requested', aggregateType: 'agent_approval', aggregateId: (row as any).id, payload: { approvalId: (row as any).id, actionType: dto.actionType, payloadHash } as any } as any);
      return row;
    });
  }

  async decideApproval(workspaceId: string, approvalId: string, decision: 'approved' | 'rejected', dto: { reason?: string; payloadHash?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentApproval);
      const row = await repo.findOne({ where: { id: approvalId, workspaceId } as any });
      if (!row) throw new NotFoundException('Approval not found');
      if (String((row as any).status) !== AgentApprovalStatus.PENDING) throw new BadRequestException(`Approval is not pending`);
      if ((row as any).expiresAt && new Date((row as any).expiresAt).getTime() < Date.now()) {
        await repo.update({ id: approvalId, workspaceId } as any, { status: AgentApprovalStatus.EXPIRED, decidedAt: new Date() } as any);
        throw new BadRequestException('Approval is expired');
      }
      const expectedHash = this.hashApprovalPayload(((row as any).payload ?? {}) as Record<string, unknown>);
      if (expectedHash !== String((row as any).payloadHash)) throw new BadRequestException('Approval payload hash mismatch');
      if (dto.payloadHash && dto.payloadHash !== expectedHash) throw new BadRequestException('Approval payload hash does not match request');

      const status = decision === 'approved' ? AgentApprovalStatus.APPROVED : AgentApprovalStatus.REJECTED;
      await repo.update({ id: approvalId, workspaceId } as any, { status, decidedBy: actorId ?? null, decidedAt: new Date(), decisionReason: dto.reason ?? null } as any);
      await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId, eventType: decision, actorId: actorId ?? null, payload: { reason: dto.reason ?? null, payloadHash: expectedHash } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: `agent_approval.${decision}`, resourceType: 'agent_approval', resourceId: approvalId, metadata: { payloadHash: expectedHash } as any } as any);
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: decision === 'approved' ? 'agent.approval_approved' : 'agent.approval_rejected', aggregateType: 'agent_approval', aggregateId: approvalId, payload: { approvalId, actionType: (row as any).actionType, payloadHash: expectedHash } as any } as any);
      // Resume waiting workflow when a workflow human-review approval is decided.
      if (String((row as any).actionType) === 'workflow.human_review' && (row as any).resourceType === 'workflow_run' && (row as any).resourceId) {
        const wfId = String((row as any).resourceId);
        const wf = await m.query(`SELECT id, status FROM workflow_runs WHERE workspace_id = $1 AND id = $2 LIMIT 1`, [workspaceId, wfId]).then((r: any[]) => r[0] ?? null);
        if (wf && String(wf.status) === 'waiting') {
          if (decision === 'approved') {
            await m.query(`UPDATE workflow_runs SET status='queued', error=NULL, finished_at=NULL, updated_at=now() WHERE workspace_id=$1 AND id=$2`, [workspaceId, wfId]);
            await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'workflow.run_requested', aggregateType: 'workflow_run', aggregateId: wfId, payload: { workspaceId, workflowRunId: wfId, resumedAfterApprovalId: approvalId } as any } as any);
          } else {
            await m.query(`UPDATE workflow_runs SET status='failed', error=$3, finished_at=now(), updated_at=now() WHERE workspace_id=$1 AND id=$2`, [workspaceId, wfId, `workflow human review rejected: ${approvalId}`]);
          }
        }
      }
      return { ...row, status, decidedBy: actorId ?? null, decidedAt: new Date(), decisionReason: dto.reason ?? null };
    });
  }

  async executeApprovedTool(workspaceId: string, approvalId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const approval = await m.getRepository(AgentApproval).findOne({ where: { id: approvalId, workspaceId } as any });
      if (!approval) throw new NotFoundException('Approval not found');
      if (String((approval as any).status) !== AgentApprovalStatus.APPROVED) throw new BadRequestException('Approval is not approved');
      if ((approval as any).actionType !== 'tool.execute') throw new BadRequestException('Approval action is not tool.execute');
      const payload = ((approval as any).payload ?? {}) as any;
      const toolKey = String(payload.toolKey ?? (approval as any).resourceId ?? '');
      if (!toolKey) throw new BadRequestException('Approval payload missing toolKey');
      const input = (payload.input ?? {}) as Record<string, unknown>;
      const runId = (payload.runId ?? (approval as any).runId ?? undefined) as string | undefined;
      const result = await this.executeTool(workspaceId, toolKey, { input, runId, approvalId, idempotencyKey: `approval:${approvalId}` }, actorId);
      if ((approval as any).runId) {
        const run = await m.getRepository(AgentRun).findOne({ where: { id: (approval as any).runId, workspaceId } as any });
        if (run && String((run as any).status) === AgentRunStatus.AWAITING_APPROVAL) {
          await m.query(`DELETE FROM agent_run_usage WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, (run as any).id]);
          await m.query(`DELETE FROM agent_run_evidence WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, (run as any).id]);
          await m.query(`DELETE FROM agent_run_messages WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, (run as any).id]);
          await m.query(`UPDATE agent_tool_calls SET step_id = NULL WHERE workspace_id = $1 AND run_id = $2 AND step_id IS NOT NULL`, [workspaceId, (run as any).id]);
          await m.query(`DELETE FROM agent_run_steps WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, (run as any).id]);
          const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'agent.run_requested', aggregateType: 'agent_run', aggregateId: (run as any).id, payload: { workspaceId, runId: (run as any).id, agentDefinitionId: (run as any).agentDefinitionId, agentVersionId: (run as any).agentVersionId, requestedBy: actorId ?? null, resumedAfterApproval: true, approvalId } } as any);
          await m.getRepository(AgentRun).update({ id: (run as any).id, workspaceId } as any, { status: AgentRunStatus.QUEUED, error: null, output: null, startedAt: null, finishedAt: null } as any);
          await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_run.resumed_after_approval', resourceType: 'agent_run', resourceId: (run as any).id, metadata: { approvalId, eventId: (evt as any).id } as any } as any);
        }
      }
      return { approvalId, executed: true, result };
    });
  }
  async listToolCalls(workspaceId: string, toolKey?: string, runId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const where: any = { workspaceId };
      if (toolKey) where.toolKey = toolKey;
      if (runId) where.runId = runId;
      return m.getRepository(AgentToolCall).find({ where, order: { createdAt: 'DESC' } as any, take: 100 });
    });
  }

  async executeTool(workspaceId: string, toolKey: string, dto: { input: Record<string, unknown>; idempotencyKey?: string; runId?: string; approvalId?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const tool = await m.getRepository(AgentToolDefinition).findOne({ where: { workspaceId, key: toolKey } as any });
      if (!tool) throw new NotFoundException('Tool not found');
      if (String((tool as any).status) !== AgentResourceStatus.ACTIVE) throw new BadRequestException('Tool is disabled');
      if (dto.runId) {
        const run = await m.getRepository(AgentRun).findOne({ where: { id: dto.runId, workspaceId } as any });
        if (!run) throw new NotFoundException('Agent run not found');
      }

      const idempotencyKey = dto.idempotencyKey ?? randomUUID();
      const callRepo = m.getRepository(AgentToolCall);
      const existing = await callRepo.findOne({ where: { workspaceId, idempotencyKey } as any });
      if (existing) return { deduped: true, toolCall: existing };

      const inputSchema = (tool as any).inputSchema as Record<string, unknown> | undefined;
      if (inputSchema && typeof inputSchema === 'object' && Object.keys(inputSchema).length > 0) {
        const { validateJsonSchema } = await import('@adverse/ai-gateway');
        const validation = validateJsonSchema(dto.input ?? {}, inputSchema as any);
        if (!validation.valid) {
          const invalid = await callRepo.save({
            workspaceId, runId: dto.runId ?? null, toolDefinitionId: (tool as any).id, toolKey, status: 'failed', idempotencyKey,
            inputRedacted: { keys: Object.keys(dto.input ?? {}).slice(0, 20) },
            errorCode: 'INVALID_INPUT', errorMessage: validation.errors.join('; ').slice(0, 1000),
            requestedBy: actorId ?? null, finishedAt: new Date(),
            metadata: { riskLevel: (tool as any).riskLevel, requiresApproval: (tool as any).requiresApproval, approvalId: null },
          } as any);
          await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_tool.invalid_input', resourceType: 'agent_tool_call', resourceId: (invalid as any).id, metadata: { toolKey, errors: validation.errors.slice(0, 10) } as any } as any);
          return { deduped: false, toolCall: invalid };
        }
      }

      let approved = false;
      let approvalId: string | null = (dto as any).approvalId ?? null;
      if (approvalId) {
        const approval = await m.getRepository(AgentApproval).findOne({ where: { id: approvalId, workspaceId } as any });
        if (!approval) throw new NotFoundException('Approval not found');
        if (String((approval as any).status) !== AgentApprovalStatus.APPROVED) throw new BadRequestException('Approval is not approved');
        const expectedHash = this.hashApprovalPayload(((approval as any).payload ?? {}) as Record<string, unknown>);
        if (expectedHash !== String((approval as any).payloadHash)) throw new BadRequestException('Approval payload hash mismatch');
        const requestedHash = this.hashApprovalPayload({ toolKey, input: dto.input ?? {}, runId: dto.runId ?? null });
        const approvalPayloadHash = this.hashApprovalPayload({ toolKey: (approval as any).resourceId ?? toolKey, input: (((approval as any).payload ?? {}) as any).input ?? {}, runId: (approval as any).runId ?? null });
        if (requestedHash !== approvalPayloadHash && String((approval as any).actionType) === 'tool.execute') throw new BadRequestException('Approval payload does not match tool execution');
        approved = true;
      }
      const decision = canExecuteToolNow({ enabled: true, requiresApproval: Boolean((tool as any).requiresApproval), riskLevel: String((tool as any).riskLevel ?? 'medium'), approved });
      if (!decision.allowed) {
        const denied = await callRepo.save({
          workspaceId, runId: dto.runId ?? null, toolDefinitionId: (tool as any).id, toolKey, status: 'denied', idempotencyKey,
          inputRedacted: { keys: Object.keys(dto.input ?? {}).slice(0, 20) },
          errorCode: decision.reason ?? 'DENIED', errorMessage: decision.reason ?? 'Tool execution denied',
          requestedBy: actorId ?? null, finishedAt: new Date(),
          metadata: { riskLevel: (tool as any).riskLevel, requiresApproval: (tool as any).requiresApproval, approvalId: null },
        } as any);
        let approval: any = null;
        if (decision.reason === 'APPROVAL_REQUIRED') {
          const payload = { toolKey, input: dto.input ?? {}, runId: dto.runId ?? null };
          const riskLevel = String((tool as any).riskLevel ?? 'high');
          const expiresInMinutes = defaultApprovalExpiryMinutes({ actionType: 'tool.execute', riskLevel });
          const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);
          approval = await m.getRepository(AgentApproval).save({
            workspaceId, runId: dto.runId ?? null, toolCallId: (denied as any).id, actionType: 'tool.execute',
            resourceType: 'agent_tool', resourceId: toolKey, status: AgentApprovalStatus.PENDING,
            riskLevel, payload, payloadHash: this.hashApprovalPayload(payload),
            reason: 'Tool execution requires approval', requestedBy: actorId ?? null, expiresAt,
            metadata: { toolCallId: (denied as any).id, expiresInMinutes },
          } as any);
          await m.getRepository(AgentApprovalEvent).save({ workspaceId, approvalId: (approval as any).id, eventType: 'requested', actorId: actorId ?? null, payload: { toolKey, toolCallId: (denied as any).id } } as any);
          await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'agent.approval_requested', aggregateType: 'agent_approval', aggregateId: (approval as any).id, payload: { approvalId: (approval as any).id, actionType: 'tool.execute', toolKey, toolCallId: (denied as any).id } } as any);
        }
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_tool.denied', resourceType: 'agent_tool_call', resourceId: (denied as any).id, metadata: { toolKey, reason: decision.reason, approvalId: (approval as any)?.id ?? null } as any } as any);
        return { deduped: false, toolCall: denied, approval };
      }

      const output = await this.executeBuiltinTool(m, workspaceId, toolKey, dto.input ?? {});
      const row = await callRepo.save({
        workspaceId, runId: dto.runId ?? null, toolDefinitionId: (tool as any).id, toolKey, status: 'succeeded', idempotencyKey,
        inputRedacted: { keys: Object.keys(dto.input ?? {}).slice(0, 20) },
        outputRedacted: output,
        requestedBy: actorId ?? null, approvedBy: approved ? actorId ?? null : null, approvalId,
        startedAt: new Date(), finishedAt: new Date(),
        metadata: { riskLevel: (tool as any).riskLevel, requiresApproval: (tool as any).requiresApproval, approvalId },
      } as any);
      if (approvalId) await m.getRepository(AgentApproval).update({ id: approvalId, workspaceId } as any, { toolCallId: (row as any).id } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_tool.executed', resourceType: 'agent_tool_call', resourceId: (row as any).id, metadata: { toolKey, approvalId } as any } as any);
      return { deduped: false, toolCall: row };
    });
  }

  private async executeBuiltinTool(m: any, workspaceId: string, toolKey: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (toolKey === 'workspace.summary') {
      const [assets, opportunities, runs] = await Promise.all([
        m.query(`SELECT COUNT(*)::int AS count FROM assets WHERE workspace_id = $1 AND deleted_at IS NULL`, [workspaceId]).then((r: any[]) => Number(r[0]?.count ?? 0)),
        m.query(`SELECT COUNT(*)::int AS count FROM opportunities WHERE workspace_id = $1 AND deleted_at IS NULL`, [workspaceId]).then((r: any[]) => Number(r[0]?.count ?? 0)),
        m.query(`SELECT COUNT(*)::int AS count FROM agent_runs WHERE workspace_id = $1 AND deleted_at IS NULL`, [workspaceId]).then((r: any[]) => Number(r[0]?.count ?? 0)),
      ]);
      return { ok: true, tool: toolKey, summary: { assets, opportunities, runs } };
    }
    if (toolKey === 'opportunity.list') {
      const limit = Math.min(Math.max(Number(input.limit ?? 10), 1), 50);
      const rows = await m.query(`SELECT id, title, status, score, created_at FROM opportunities WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT $2`, [workspaceId, limit]);
      return { ok: true, tool: toolKey, items: rows };
    }
    if (toolKey === 'workflow.list') {
      const limit = Math.min(Math.max(Number(input.limit ?? 10), 1), 50);
      const rows = await m.query(`SELECT id, definition_id, status, current_node, created_at FROM workflow_runs WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT $2`, [workspaceId, limit]);
      return { ok: true, tool: toolKey, items: rows };
    }
    return { ok: true, mode: 'noop', tool: toolKey };
  }

  async listModelPolicies(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentModelPolicy).find({ order: { createdAt: 'DESC' } }),
    );
  }

  async createModelPolicy(workspaceId: string, dto: CreateAgentModelPolicyDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentModelPolicy);
      const existing = await repo.findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new BadRequestException('Model policy key already exists');
      const row = await repo.save({
          workspaceId,
          key: dto.key,
          name: dto.name,
          description: (dto.description ?? null) as any,
          provider: dto.provider,
          model: dto.model,
          parameters: dto.parameters ?? {},
          maxInputTokens: dto.maxInputTokens ?? null,
          maxOutputTokens: dto.maxOutputTokens ?? null,
          maxCostPerRun: dto.maxCostPerRun ?? null,
          currencyCode: dto.currencyCode ?? 'USD',
          status: (dto.status ?? AgentResourceStatus.ACTIVE) as AgentResourceStatus,
          createdBy: actorId ?? null,
        });

      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_model_policy.created',
        resourceType: 'agent_model_policy',
        resourceId: row.id,
        metadata: { key: row.key } as any,
      });
      return row;
    });
  }


  async setDefinitionStatus(workspaceId: string, agentId: string, status: AgentDefinitionStatus, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentDefinition);
      const agent = await repo.findOne({ where: { id: agentId, workspaceId } as any });
      if (!agent) throw new NotFoundException('Agent definition not found');
      (agent as any).status = status;
      await repo.save(agent);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_definition.status_changed', resourceType: 'agent_definition', resourceId: agentId, metadata: { status } as any } as any);
      return agent;
    });
  }

  async createRun(workspaceId: string, agentId: string, dto: { agentVersionId?: string; goal?: string; input?: Record<string, unknown>; idempotencyKey?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const agent = await m.getRepository(AgentDefinition).findOne({ where: { id: agentId, workspaceId } as any });
      if (!agent) throw new NotFoundException('Agent definition not found');
      if (String((agent as any).status) === AgentDefinitionStatus.ARCHIVED) throw new BadRequestException('Agent definition is archived');
      const injection = assessUntrustedText(`${dto.goal ?? ''}\n${JSON.stringify(dto.input ?? {})}`, { maxLength: 12000 });
      if (injection.suspected) throw new BadRequestException(`Prompt injection suspected in run input (${injection.signals.join(',')})`);
      const versionId = dto.agentVersionId ?? ((agent as any).currentVersionId as string | null);
      if (!versionId) throw new BadRequestException('Agent has no active/current version');
      const version = await m.getRepository(AgentVersion).findOne({ where: { id: versionId, agentDefinitionId: agentId, workspaceId } as any });
      if (!version) throw new NotFoundException('Agent version not found');
      if (String((version as any).status) !== AgentVersionStatus.ACTIVE) throw new BadRequestException('Agent version must be active to run');

      const idem = dto.idempotencyKey ?? null;
      const runRepo = m.getRepository(AgentRun);
      if (idem) {
        const existing = await runRepo.findOne({ where: { workspaceId, idempotencyKey: idem } as any });
        if (existing) return { accepted: true, deduped: true, runId: (existing as any).id, status: (existing as any).status };
      }
      const modelPolicy = (version as any).modelPolicyId
        ? await m.getRepository(AgentModelPolicy).findOne({ where: { id: (version as any).modelPolicyId, workspaceId } as any })
        : null;
      const provider = modelPolicy ? String((modelPolicy as any).provider ?? 'unknown') : null;
      const decision = await this.agentOps.evaluateRun(workspaceId, agentId, provider);
      if (!decision.allowed) throw new BadRequestException(`Agent run blocked: ${decision.reason}`);
      const maxConcurrent = decision.policy.maxConcurrentRuns ?? Number(process.env.AGENT_RUN_MAX_CONCURRENT ?? 5);
      const activeCount = await runRepo.count({ where: [
        { workspaceId, agentDefinitionId: agentId, status: AgentRunStatus.QUEUED } as any,
        { workspaceId, agentDefinitionId: agentId, status: AgentRunStatus.RUNNING } as any,
      ] });
      if (activeCount >= maxConcurrent) throw new BadRequestException(`Agent run concurrency limit reached (${maxConcurrent})`);
      const run = await runRepo.save({
        workspaceId,
        agentDefinitionId: agentId,
        agentVersionId: (version as any).id,
        status: AgentRunStatus.QUEUED,
        trigger: 'manual',
        goal: dto.goal ?? null,
        input: dto.input ?? {},
        idempotencyKey: idem,
        requestedBy: actorId ?? null,
        metadata: { agentKey: (agent as any).key, version: (version as any).version },
      } as any);

      const evt = await m.getRepository(OutboxEvent).save({
        workspaceId,
        eventType: 'agent.run_requested',
        aggregateType: 'agent_run',
        aggregateId: (run as any).id,
        payload: { workspaceId, runId: (run as any).id, agentDefinitionId: agentId, agentVersionId: (version as any).id, requestedBy: actorId ?? null },
      } as any);

      await m.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_run.created',
        resourceType: 'agent_run',
        resourceId: (run as any).id,
        metadata: { agentDefinitionId: agentId, agentVersionId: (version as any).id, eventId: (evt as any).id } as any,
      } as any);

      return { accepted: true, runId: (run as any).id, eventId: (evt as any).id, status: (run as any).status };
    });
  }

  async listRuns(workspaceId: string, agentId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const agent = await m.getRepository(AgentDefinition).findOne({ where: { id: agentId, workspaceId } as any });
      if (!agent) throw new NotFoundException('Agent definition not found');
      return m.getRepository(AgentRun).find({ where: { agentDefinitionId: agentId, workspaceId } as any, order: { createdAt: 'DESC' } as any, take: 100 });
    });
  }

  private async loadRunDetail(workspaceId: string, run: any) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const runId = (run as any).id;
      const [steps, messages, evidence, usage, toolCalls] = await Promise.all([
        m.query(`SELECT id, step_index, type, name, status, input, output, error, started_at, finished_at, created_at FROM agent_run_steps WHERE workspace_id = $1 AND run_id = $2 ORDER BY step_index ASC, created_at ASC`, [workspaceId, runId]),
        m.query(`SELECT id, step_id, sequence, role, content, payload, created_at FROM agent_run_messages WHERE workspace_id = $1 AND run_id = $2 ORDER BY sequence ASC, created_at ASC`, [workspaceId, runId]),
        m.query(`SELECT id, step_id, evidence_type, ref_type, ref_id, payload, created_at FROM agent_run_evidence WHERE workspace_id = $1 AND run_id = $2 ORDER BY created_at ASC`, [workspaceId, runId]),
        m.query(`SELECT id, step_id, provider, model, input_tokens, output_tokens, cost_micros_usd, metadata, created_at FROM agent_run_usage WHERE workspace_id = $1 AND run_id = $2 ORDER BY created_at ASC`, [workspaceId, runId]),
        m.query(`SELECT id, step_id, tool_key, status, idempotency_key, error_code, error_message, approval_id, requested_by, started_at, finished_at, created_at FROM agent_tool_calls WHERE workspace_id = $1 AND run_id = $2 ORDER BY created_at ASC`, [workspaceId, runId]),
      ]);
      const totalCostMicrosUsd = (usage as Array<{ cost_micros_usd?: string | number }>).reduce((acc, r) => acc + BigInt(String(r.cost_micros_usd ?? '0')), 0n).toString();
      const totalInputTokens = (usage as Array<{ input_tokens?: number }>).reduce((acc, r) => acc + Number(r.input_tokens ?? 0), 0);
      const totalOutputTokens = (usage as Array<{ output_tokens?: number }>).reduce((acc, r) => acc + Number(r.output_tokens ?? 0), 0);
      return { ...run, steps, messages, evidence, usage, toolCalls, totals: { costMicrosUsd: totalCostMicrosUsd, inputTokens: totalInputTokens, outputTokens: totalOutputTokens } };
    });
  }

  async getRun(workspaceId: string, agentId: string, runId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const run = await m.getRepository(AgentRun).findOne({ where: { id: runId, agentDefinitionId: agentId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      return this.loadRunDetail(workspaceId, run);
    });
  }

  async listWorkspaceRuns(workspaceId: string, agentDefinitionId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const where: any = { workspaceId };
      if (agentDefinitionId) where.agentDefinitionId = agentDefinitionId;
      return m.getRepository(AgentRun).find({ where, order: { createdAt: 'DESC' } as any, take: 100 });
    });
  }

  async getWorkspaceRun(workspaceId: string, runId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const run = await m.getRepository(AgentRun).findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      return this.loadRunDetail(workspaceId, run);
    });
  }

  async cancelWorkspaceRun(workspaceId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const run = await m.getRepository(AgentRun).findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      return this.cancelRun(workspaceId, String((run as any).agentDefinitionId), runId, actorId);
    });
  }

  async retryWorkspaceRun(workspaceId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const run = await m.getRepository(AgentRun).findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      return this.retryRun(workspaceId, String((run as any).agentDefinitionId), runId, actorId);
    });
  }

  async cancelRun(workspaceId: string, agentId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentRun);
      const run = await repo.findOne({ where: { id: runId, agentDefinitionId: agentId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      const status = String((run as any).status);
      if (['succeeded', 'failed', 'cancelled'].includes(status)) return { cancelled: false, runId, status };
      await repo.update({ id: runId, workspaceId } as any, { status: AgentRunStatus.CANCELLED, finishedAt: new Date(), error: `cancelled by ${actorId ?? 'system'}` } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_run.cancelled', resourceType: 'agent_run', resourceId: runId, metadata: {} as any } as any);
      return { cancelled: true, runId, status: AgentRunStatus.CANCELLED };
    });
  }
  async retryRun(workspaceId: string, agentId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(AgentRun);
      const run = await repo.findOne({ where: { id: runId, agentDefinitionId: agentId, workspaceId } as any });
      if (!run) throw new NotFoundException('Agent run not found');
      const status = String((run as any).status);
      if (!['failed', 'cancelled', 'awaiting_approval'].includes(status)) throw new BadRequestException(`Run cannot be retried from status ${status}`);
      // clear previous run artifacts so step/message unique constraints don't block rerun
      await m.query(`DELETE FROM agent_run_usage WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, runId]);
      await m.query(`DELETE FROM agent_run_evidence WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, runId]);
      await m.query(`DELETE FROM agent_run_messages WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, runId]);
      await m.query(`DELETE FROM agent_tool_calls WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, runId]);
      await m.query(`DELETE FROM agent_run_steps WHERE workspace_id = $1 AND run_id = $2`, [workspaceId, runId]);
      await repo.update({ id: runId, workspaceId } as any, { status: AgentRunStatus.QUEUED, error: null, output: null, startedAt: null, finishedAt: null } as any);
      const evt = await m.getRepository(OutboxEvent).save({
        workspaceId,
        eventType: 'agent.run_requested',
        aggregateType: 'agent_run',
        aggregateId: runId,
        payload: { workspaceId, runId, agentDefinitionId: agentId, agentVersionId: (run as any).agentVersionId, requestedBy: actorId ?? null, retried: true },
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'agent_run.retried', resourceType: 'agent_run', resourceId: runId, metadata: { eventId: (evt as any).id } as any } as any);
      return { accepted: true, runId, eventId: (evt as any).id, status: AgentRunStatus.QUEUED };
    });
  }
}
