import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditLog, OutboxEvent, WorkflowCheckpoint, WorkflowDefinition, WorkflowRun, withWorkspaceContext } from '@adverse/database';
import { assessUntrustedText } from '@adverse/agent-policy';

@Injectable()
export class WorkflowsService {
  constructor(private readonly dataSource: DataSource) {}

  async listDefinitions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(WorkflowDefinition).find({ order: { createdAt: 'DESC' } as any }));
  }

  async getDefinition(workspaceId: string, id: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const row = await m.getRepository(WorkflowDefinition).findOne({ where: { id } as any });
      if (!row) throw new NotFoundException('Workflow definition not found');
      return row;
    });
  }

  listGraphs() {
    return [
      { key: 'opportunity-discovery', nodes: ['start', 'collect_signals', 'cluster_keywords', 'score_opportunities', 'human_review', 'complete'] },
      { key: 'content-research', nodes: ['start', 'gather_sources', 'draft_brief', 'complete'] },
      { key: 'content-quality', nodes: ['start', 'quality_checks', 'recommendations', 'complete'] },
    ];
  }

  async createDefinition(workspaceId: string, dto: { key: string; name: string; description?: string; graphKey: string; config?: Record<string, unknown> }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(WorkflowDefinition);
      const existing = await repo.findOne({ where: { workspaceId, key: dto.key } as any });
      if (existing) throw new BadRequestException('Workflow definition key already exists');
      const row = await repo.save({ workspaceId, key: dto.key, name: dto.name, description: dto.description ?? null, graphKey: dto.graphKey, status: 'active', config: dto.config ?? {}, createdBy: actorId ?? null } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'workflow_definition.created', resourceType: 'workflow_definition', resourceId: (row as any).id, metadata: { key: dto.key, graphKey: dto.graphKey } as any } as any);
      return row;
    });
  }

  async createRun(workspaceId: string, definitionId: string, dto: { input?: Record<string, unknown> }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const def = await m.getRepository(WorkflowDefinition).findOne({ where: { id: definitionId, workspaceId } as any });
      if (!def) throw new NotFoundException('Workflow definition not found');
      const injection = assessUntrustedText(JSON.stringify(dto.input ?? {}), { maxLength: 12000 });
      if (injection.suspected) throw new BadRequestException(`Prompt injection suspected in workflow input (${injection.signals.join(',')})`);
      const run = await m.getRepository(WorkflowRun).save({ workspaceId, definitionId, status: 'queued', currentNode: 'start', input: dto.input ?? {}, output: null, error: null, requestedBy: actorId ?? null, metadata: { graphKey: (def as any).graphKey } } as any);
      await m.getRepository(WorkflowCheckpoint).save({ workspaceId, runId: (run as any).id, sequence: 0, nodeKey: 'start', state: { input: dto.input ?? {}, refs: [] }, metadata: { kind: 'input' } } as any);
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'workflow.run_requested', aggregateType: 'workflow_run', aggregateId: (run as any).id, payload: { workspaceId, workflowRunId: (run as any).id, definitionId, graphKey: (def as any).graphKey } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'workflow_run.created', resourceType: 'workflow_run', resourceId: (run as any).id, metadata: { definitionId, eventId: (evt as any).id } as any } as any);
      return { accepted: true, runId: (run as any).id, eventId: (evt as any).id, status: (run as any).status };
    });
  }

  async cancelRun(workspaceId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(WorkflowRun);
      const run = await repo.findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Workflow run not found');
      const status = String((run as any).status);
      if (['succeeded', 'failed', 'cancelled'].includes(status)) return { cancelled: false, runId, status };
      await repo.update({ id: runId, workspaceId } as any, { status: 'cancelled', finishedAt: new Date(), error: `cancelled by ${actorId ?? 'system'}` } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'workflow_run.cancelled', resourceType: 'workflow_run', resourceId: runId, metadata: {} as any } as any);
      return { cancelled: true, runId, status: 'cancelled' };
    });
  }

  async resumeRun(workspaceId: string, runId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(WorkflowRun);
      const run = await repo.findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Workflow run not found');
      const status = String((run as any).status);
      if (!['failed', 'cancelled', 'awaiting_approval', 'waiting'].includes(status)) throw new BadRequestException(`Workflow run cannot be resumed from status ${status}`);
      await repo.update({ id: runId, workspaceId } as any, { status: 'queued', error: null, finishedAt: null } as any);
      const def = await m.getRepository(WorkflowDefinition).findOne({ where: { id: (run as any).definitionId, workspaceId } as any });
      const evt = await m.getRepository(OutboxEvent).save({ workspaceId, eventType: 'workflow.run_requested', aggregateType: 'workflow_run', aggregateId: runId, payload: { workspaceId, workflowRunId: runId, definitionId: (run as any).definitionId, graphKey: (def as any)?.graphKey ?? null, resumed: true } } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'workflow_run.resumed', resourceType: 'workflow_run', resourceId: runId, metadata: { eventId: (evt as any).id } as any } as any);
      return { accepted: true, runId, eventId: (evt as any).id, status: 'queued' };
    });
  }

  async listRuns(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(WorkflowRun).find({ order: { createdAt: 'DESC' } as any, take: 100 }));
  }

  async getRun(workspaceId: string, runId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const run = await m.getRepository(WorkflowRun).findOne({ where: { id: runId, workspaceId } as any });
      if (!run) throw new NotFoundException('Workflow run not found');
      const checkpoints = await m.getRepository(WorkflowCheckpoint).find({ where: { runId, workspaceId } as any, order: { sequence: 'ASC' } as any });
      return { ...run, checkpoints };
    });
  }
}
