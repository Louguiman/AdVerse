import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AgentDefinition,
  AgentDefinitionStatus,
  AgentEvaluation,
  AgentEvaluationStatus,
  AgentModelPolicy,
  AgentPrompt,
  AgentPromptStatus,
  AgentToolDefinition,
  AgentVersion,
  AgentVersionStatus,
  AuditLog,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { evaluateVersionValidation } from '@adverse/agent-domain';
import { evaluateActivationPolicy, type ActivationPolicyConfig } from '@adverse/agent-policy';
import { CreateAgentDefinitionDto } from './dto/create-agent-definition.dto';
import { CreateAgentVersionDto } from './dto/create-agent-version.dto';
import { CreateAgentPromptDto } from './dto/create-agent-prompt.dto';
import { CreateAgentEvaluationDto, RecordAgentEvaluationResultDto } from './dto/create-agent-evaluation.dto';
import { CreateAgentToolDto } from './dto/create-agent-tool.dto';
import { CreateAgentModelPolicyDto } from './dto/create-agent-model-policy.dto';

function activationPolicyConfig(): ActivationPolicyConfig {
  const flag = (process.env.AGENT_ACTIVATION_REQUIRE_EVALUATION ?? 'true').trim().toLowerCase();
  const rawMinimum = process.env.AGENT_ACTIVATION_MIN_SCORE?.trim();
  const parsedMinimum = rawMinimum ? Number.parseFloat(rawMinimum) : undefined;
  return {
    requirePassingEvaluation: !['false', '0', 'off', 'no'].includes(flag),
    minimumScore: parsedMinimum !== undefined && Number.isFinite(parsedMinimum) ? parsedMinimum : undefined,
  };
}

@Injectable()
export class AgentRegistryService {
  constructor(private readonly dataSource: DataSource) {}

  listDefinitions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentDefinition).find({ order: { createdAt: 'DESC' } }),
    );
  }

  async getDefinition(workspaceId: string, definitionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const definition = await this.requireDefinition(m, workspaceId, definitionId);
      const versions = await m.getRepository(AgentVersion).find({
        where: { workspaceId, agentDefinitionId: definitionId } as any,
        order: { version: 'DESC' },
      });
      return { definition, versions };
    });
  }

  createDefinition(workspaceId: string, dto: CreateAgentDefinitionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const existing = await m.getRepository(AgentDefinition).findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new ConflictException('Agent definition key already exists');
      const definition = await m.getRepository(AgentDefinition).save({
        workspaceId,
        key: dto.key,
        name: dto.name,
        description: dto.description ?? null,
        category: dto.category ?? null,
        status: AgentDefinitionStatus.DRAFT,
        metadata: dto.metadata ?? {},
        createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_definition.created',
        resourceType: 'agent_definition', resourceId: definition.id, metadata: { key: definition.key },
      });
      return definition;
    });
  }

  listVersions(workspaceId: string, definitionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireDefinition(m, workspaceId, definitionId);
      return m.getRepository(AgentVersion).find({
        where: { workspaceId, agentDefinitionId: definitionId } as any,
        order: { version: 'DESC' },
      });
    });
  }

  createVersion(workspaceId: string, definitionId: string, dto: CreateAgentVersionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireDefinition(m, workspaceId, definitionId);
      if (dto.modelPolicyId) {
        const policy = await m.getRepository(AgentModelPolicy).findOne({ where: { id: dto.modelPolicyId, workspaceId } as any });
        if (!policy) throw new NotFoundException('Model policy not found');
      }
      const latest = await m.getRepository(AgentVersion).findOne({
        where: { workspaceId, agentDefinitionId: definitionId } as any,
        order: { version: 'DESC' },
      });
      const version = await m.getRepository(AgentVersion).save({
        workspaceId,
        agentDefinitionId: definitionId,
        version: (latest?.version ?? 0) + 1,
        status: AgentVersionStatus.DRAFT,
        modelPolicyId: dto.modelPolicyId ?? null,
        config: dto.config ?? {},
        changelog: dto.changelog ?? null,
        createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_version.created',
        resourceType: 'agent_version', resourceId: version.id,
        metadata: { agentDefinitionId: definitionId, version: version.version },
      });
      return version;
    });
  }

  listPrompts(workspaceId: string, definitionId: string, versionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireVersion(m, workspaceId, definitionId, versionId);
      return m.getRepository(AgentPrompt).find({
        where: { workspaceId, agentVersionId: versionId } as any,
        order: { key: 'ASC' },
      });
    });
  }

  upsertPrompt(
    workspaceId: string,
    definitionId: string,
    versionId: string,
    dto: CreateAgentPromptDto,
    actorId?: string,
  ) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await this.requireVersion(m, workspaceId, definitionId, versionId);
      if (version.status !== AgentVersionStatus.DRAFT) {
        throw new BadRequestException('Prompts can only be changed while the version is draft');
      }
      const repo = m.getRepository(AgentPrompt);
      const existing = await repo.findOne({ where: { workspaceId, agentVersionId: versionId, key: dto.key } as any });
      const row = existing
        ? await repo.save({
            ...existing,
            content: dto.content,
            variables: dto.variables ?? existing.variables,
            status: dto.status ?? existing.status,
          })
        : await repo.save({
            workspaceId, agentVersionId: versionId, key: dto.key,
            content: dto.content, variables: dto.variables ?? {},
            status: dto.status ?? AgentPromptStatus.DRAFT, createdBy: actorId ?? null,
          });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: existing ? 'agent_prompt.updated' : 'agent_prompt.created',
        resourceType: 'agent_prompt', resourceId: row.id,
        metadata: { agentVersionId: versionId, key: row.key },
      });
      return row;
    });
  }

  validateVersion(workspaceId: string, definitionId: string, versionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const version = await this.requireVersion(m, workspaceId, definitionId, versionId);
      if (version.status === AgentVersionStatus.VALIDATED) return version;
      const promptCount = await m.getRepository(AgentPrompt).count({
        where: { workspaceId, agentVersionId: versionId, status: AgentPromptStatus.ACTIVE } as any,
      });
      const decision = evaluateVersionValidation({
        versionStatus: version.status,
        activePromptCount: promptCount,
      });
      if (!decision.allowed) {
        throw new BadRequestException(decision.reasons.join('; '));
      }
      version.status = AgentVersionStatus.VALIDATED;
      version.validatedAt = new Date();
      await m.getRepository(AgentVersion).save(version);
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_version.validated',
        resourceType: 'agent_version', resourceId: version.id,
        metadata: { agentDefinitionId: definitionId, version: version.version },
      });
      return version;
    });
  }

  activateVersion(workspaceId: string, definitionId: string, versionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const definition = await this.requireDefinition(m, workspaceId, definitionId);
      const version = await this.requireVersion(m, workspaceId, definitionId, versionId);
      const [activePromptCount, evaluations] = await Promise.all([
        m.getRepository(AgentPrompt).count({
          where: { workspaceId, agentVersionId: versionId, status: AgentPromptStatus.ACTIVE } as any,
        }),
        m.getRepository(AgentEvaluation).find({
          where: { workspaceId, agentVersionId: versionId } as any,
        }),
      ]);
      const decision = evaluateActivationPolicy({
        versionStatus: version.status,
        activePromptCount,
        evaluations: evaluations.map((evaluation) => ({
          status: evaluation.status,
          score: evaluation.score,
          passed: evaluation.passed,
        })),
        policy: activationPolicyConfig(),
      });
      if (!decision.allowed) {
        throw new BadRequestException(decision.reasons.join('; '));
      }
      await m.getRepository(AgentVersion).update(
        { workspaceId, agentDefinitionId: definitionId, status: AgentVersionStatus.ACTIVE } as any,
        { status: AgentVersionStatus.DEPRECATED },
      );
      version.status = AgentVersionStatus.ACTIVE;
      version.activatedAt = new Date();
      await m.getRepository(AgentVersion).save(version);
      if (definition.status !== AgentDefinitionStatus.ACTIVE) {
        definition.status = AgentDefinitionStatus.ACTIVE;
        await m.getRepository(AgentDefinition).save(definition);
      }
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_version.activated',
        resourceType: 'agent_version', resourceId: version.id,
        metadata: { agentDefinitionId: definitionId, version: version.version },
      });
      await m.getRepository(OutboxEvent).insert({
        workspaceId, eventType: 'agent.version_activated', aggregateType: 'agent_version',
        aggregateId: version.id,
        payload: { agentVersionId: version.id, agentDefinitionId: definitionId, version: version.version },
      });
      return version;
    });
  }

  listEvaluations(workspaceId: string, definitionId: string, versionId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      await this.requireVersion(m, workspaceId, definitionId, versionId);
      return m.getRepository(AgentEvaluation).find({
        where: { workspaceId, agentVersionId: versionId } as any,
        order: { createdAt: 'DESC' },
      });
    });
  }

  createEvaluation(
    workspaceId: string,
    definitionId: string,
    versionId: string,
    dto: CreateAgentEvaluationDto,
    actorId?: string,
  ) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireVersion(m, workspaceId, definitionId, versionId);
      const evaluation = await m.getRepository(AgentEvaluation).save({
        workspaceId, agentVersionId: versionId, datasetKey: dto.datasetKey ?? null,
        status: AgentEvaluationStatus.PENDING, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_evaluation.created',
        resourceType: 'agent_evaluation', resourceId: evaluation.id,
        metadata: { agentVersionId: versionId, datasetKey: evaluation.datasetKey } as any,
      });
      return evaluation;
    });
  }

  recordEvaluationResult(
    workspaceId: string,
    definitionId: string,
    versionId: string,
    evaluationId: string,
    dto: RecordAgentEvaluationResultDto,
    actorId?: string,
  ) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireVersion(m, workspaceId, definitionId, versionId);
      const repo = m.getRepository(AgentEvaluation);
      const evaluation = await repo.findOne({ where: { id: evaluationId, workspaceId, agentVersionId: versionId } as any });
      if (!evaluation) throw new NotFoundException('Evaluation not found');
      if (evaluation.status !== AgentEvaluationStatus.PENDING && evaluation.status !== AgentEvaluationStatus.RUNNING) {
        throw new BadRequestException('Evaluation already finished');
      }
      if (dto.status === AgentEvaluationStatus.PENDING || dto.status === AgentEvaluationStatus.RUNNING) {
        throw new BadRequestException('Result status must be passed, failed or error');
      }
      evaluation.status = dto.status;
      evaluation.score = dto.score !== undefined ? String(dto.score) : null;
      evaluation.passed = dto.passed ?? (dto.status === AgentEvaluationStatus.PASSED);
      evaluation.results = dto.results ?? {};
      evaluation.error = dto.error ?? null;
      evaluation.finishedAt = new Date();
      await repo.save(evaluation);
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_evaluation.finished',
        resourceType: 'agent_evaluation', resourceId: evaluation.id,
        metadata: { agentVersionId: versionId, status: evaluation.status, score: evaluation.score } as any,
      });
      return evaluation;
    });
  }

  listTools(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentToolDefinition).find({ order: { createdAt: 'DESC' } }),
    );
  }

  createTool(workspaceId: string, dto: CreateAgentToolDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const existing = await m.getRepository(AgentToolDefinition).findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new ConflictException('Tool key already exists');
      const tool = await m.getRepository(AgentToolDefinition).save({
        workspaceId,
        key: dto.key,
        name: dto.name,
        description: dto.description ?? null,
        riskLevel: dto.riskLevel,
        requiresApproval: dto.requiresApproval ?? true,
        inputSchema: dto.inputSchema ?? {},
        config: dto.config ?? {},
        status: dto.status,
        createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_tool.created',
        resourceType: 'agent_tool', resourceId: tool.id, metadata: { key: tool.key, riskLevel: tool.riskLevel },
      });
      return tool;
    });
  }

  listModelPolicies(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AgentModelPolicy).find({ order: { createdAt: 'DESC' } }),
    );
  }

  createModelPolicy(workspaceId: string, dto: CreateAgentModelPolicyDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const existing = await m.getRepository(AgentModelPolicy).findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new ConflictException('Model policy key already exists');
      const policy = await m.getRepository(AgentModelPolicy).save({
        workspaceId,
        key: dto.key,
        name: dto.name,
        provider: dto.provider,
        model: dto.model,
        parameters: dto.parameters ?? {},
        maxInputTokens: dto.maxInputTokens ?? null,
        maxOutputTokens: dto.maxOutputTokens ?? null,
        maxCostPerRun: dto.maxCostPerRun ?? null,
        currencyCode: dto.currencyCode ?? 'USD',
        status: dto.status,
        createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({
        workspaceId, actorId: actorId ?? null, action: 'agent_model_policy.created',
        resourceType: 'agent_model_policy', resourceId: policy.id, metadata: { key: policy.key, provider: policy.provider, model: policy.model },
      });
      return policy;
    });
  }

  private async requireDefinition(m: EntityManager, workspaceId: string, definitionId: string) {
    const definition = await m.getRepository(AgentDefinition).findOne({
      where: { id: definitionId, workspaceId } as any,
    });
    if (!definition) throw new NotFoundException('Agent definition not found');
    return definition;
  }

  private async requireVersion(m: EntityManager, workspaceId: string, definitionId: string, versionId: string) {
    const version = await m.getRepository(AgentVersion).findOne({
      where: { id: versionId, workspaceId, agentDefinitionId: definitionId } as any,
    });
    if (!version) throw new NotFoundException('Agent version not found');
    return version;
  }
}
