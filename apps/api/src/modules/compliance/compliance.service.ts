import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AuditLog,
  DataDeletionRequest,
  DataDeletionStatus,
  DataExportRequest,
  DataExportStatus,
  OutboxEvent,
  RetentionAction,
  RetentionPolicy,
  RetentionPolicyStatus,
  Workspace,
  withWorkspaceContext,
} from '@adverse/database';
import type { ExportAuditLogDto } from './dto/export-audit-log.dto';
import type { ApplyRetentionPolicyDto } from './dto/apply-retention-policy.dto';
import type { CreateDataExportDto } from './dto/create-data-export.dto';
import type { CreateDataDeletionDto, RejectDataDeletionDto } from './dto/create-data-deletion.dto';
import type { UpsertRetentionPolicyDto } from './dto/upsert-retention-policy.dto';

const RESOURCE_TYPE_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;
const SUPPORTED_RETENTION_RESOURCES = new Set(['audit_logs', 'webhook_deliveries']);

@Injectable()
export class ComplianceService {
  constructor(private readonly dataSource: DataSource) {}

  listRetention(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(RetentionPolicy).find({ where: { workspaceId }, order: { resourceType: 'ASC' } }),
    );
  }

  upsertRetention(workspaceId: string, resourceType: string, dto: UpsertRetentionPolicyDto, userId: string) {
    if (!RESOURCE_TYPE_PATTERN.test(resourceType)) throw new BadRequestException('Invalid retention resource type');
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(RetentionPolicy);
      let policy = await repository.findOne({ where: { workspaceId, resourceType } });
      if (!policy) {
        policy = repository.create({
          workspaceId,
          resourceType,
          retentionDays: dto.retentionDays,
          action: dto.action ?? RetentionAction.DELETE,
          status: dto.status ?? RetentionPolicyStatus.ACTIVE,
          metadata: dto.metadata ?? {},
        });
      } else {
        policy.retentionDays = dto.retentionDays;
        if (dto.action !== undefined) policy.action = dto.action;
        if (dto.status !== undefined) policy.status = dto.status;
        if (dto.metadata !== undefined) policy.metadata = dto.metadata;
      }
      const saved = await repository.save(policy);
      await this.audit(manager, workspaceId, userId, 'compliance.retention_policy_updated', 'retention_policy', saved.id, {
        resourceType: saved.resourceType,
        retentionDays: saved.retentionDays,
        action: saved.action,
        status: saved.status,
      });
      return saved;
    });
  }

  listExports(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(DataExportRequest).find({ where: { workspaceId }, order: { createdAt: 'DESC' } }),
    );
  }

  createExport(workspaceId: string, dto: CreateDataExportDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(DataExportRequest);
      const saved = await repository.save(repository.create({
        workspaceId,
        requestedBy: userId,
        status: DataExportStatus.REQUESTED,
        format: dto.format ?? 'json',
        result: null,
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        metadata: dto.metadata ?? {},
      }));
      await this.audit(manager, workspaceId, userId, 'compliance.export_requested', 'data_export_request', saved.id, {
        format: saved.format,
      });
      await this.emit(manager, workspaceId, 'compliance.export_requested', 'data_export_request', saved.id, {
        workspaceId,
        exportId: saved.id,
      });
      return saved;
    });
  }

  getExport(workspaceId: string, exportId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const row = await manager.getRepository(DataExportRequest).findOne({ where: { id: exportId, workspaceId } });
      if (!row) throw new NotFoundException('Data export request not found');
      return row;
    });
  }

  listDeletions(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(DataDeletionRequest).find({ where: { workspaceId }, order: { createdAt: 'DESC' } }),
    );
  }

  getDeletion(workspaceId: string, deletionId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const row = await manager.getRepository(DataDeletionRequest).findOne({ where: { id: deletionId, workspaceId } });
      if (!row) throw new NotFoundException('Data deletion request not found');
      return row;
    });
  }

  createDeletion(workspaceId: string, dto: CreateDataDeletionDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const workspace = await manager.getRepository(Workspace).findOne({ where: { id: workspaceId } });
      if (!workspace) throw new NotFoundException('Workspace not found');
      if (workspace.slug !== dto.confirmWorkspaceSlug) throw new BadRequestException('Workspace slug confirmation does not match');
      const repository = manager.getRepository(DataDeletionRequest);
      const saved = await repository.save(repository.create({
        workspaceId,
        workspaceSlug: workspace.slug,
        requestedBy: userId,
        status: DataDeletionStatus.REQUESTED,
        reason: dto.reason ?? null,
        approvedBy: null,
        approvedAt: null,
        completedAt: null,
        result: null,
        errorMessage: null,
        metadata: {},
      }));
      await this.audit(manager, workspaceId, userId, 'compliance.deletion_requested', 'data_deletion_request', saved.id, {
        workspaceSlug: saved.workspaceSlug,
      });
      return saved;
    });
  }

  approveDeletion(workspaceId: string, deletionId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(DataDeletionRequest);
      const request = await repository.findOne({ where: { id: deletionId, workspaceId } });
      if (!request) throw new NotFoundException('Data deletion request not found');
      if (request.status !== DataDeletionStatus.REQUESTED) throw new BadRequestException('Only requested deletions can be approved');
      request.status = DataDeletionStatus.APPROVED;
      request.approvedBy = userId;
      request.approvedAt = new Date();
      const saved = await repository.save(request);
      await this.audit(manager, workspaceId, userId, 'compliance.deletion_approved', 'data_deletion_request', saved.id, {
        workspaceSlug: saved.workspaceSlug,
      });
      await this.emit(manager, workspaceId, 'compliance.deletion_approved', 'data_deletion_request', saved.id, {
        workspaceId,
        deletionId: saved.id,
        requestedBy: saved.requestedBy,
      });
      return saved;
    });
  }

  rejectDeletion(workspaceId: string, deletionId: string, dto: RejectDataDeletionDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(DataDeletionRequest);
      const request = await repository.findOne({ where: { id: deletionId, workspaceId } });
      if (!request) throw new NotFoundException('Data deletion request not found');
      if (request.status !== DataDeletionStatus.REQUESTED) throw new BadRequestException('Only requested deletions can be rejected');
      request.status = DataDeletionStatus.REJECTED;
      request.metadata = { ...request.metadata, rejectionReason: dto.reason ?? null };
      const saved = await repository.save(request);
      await this.audit(manager, workspaceId, userId, 'compliance.deletion_rejected', 'data_deletion_request', saved.id, {
        reason: dto.reason ?? null,
      });
      return saved;
    });
  }

  listMyDeletions(userId: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
      return manager.getRepository(DataDeletionRequest).find({
        where: { requestedBy: userId },
        order: { createdAt: 'DESC' },
      });
    });
  }

  applyRetention(workspaceId: string, dto: ApplyRetentionPolicyDto, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const policies = await manager.getRepository(RetentionPolicy).find({
        where: { workspaceId, status: RetentionPolicyStatus.ACTIVE },
      });
      const dryRun = dto.dryRun ?? false;
      const results: Array<{ resourceType: string; action: RetentionAction; cutoff: string; affected: number; skipped?: string }> = [];
      for (const policy of policies) {
        const cutoff = new Date(Date.now() - policy.retentionDays * 86_400_000);
        if (!SUPPORTED_RETENTION_RESOURCES.has(policy.resourceType)) {
          results.push({ resourceType: policy.resourceType, action: policy.action, cutoff: cutoff.toISOString(), affected: 0, skipped: 'unsupported' });
          continue;
        }
        const table = policy.resourceType;
        let affected = 0;
        if (dryRun) {
          const rows = await manager.query(
            `SELECT count(*)::int AS affected FROM ${table} WHERE workspace_id = $1 AND created_at < $2`,
            [workspaceId, cutoff],
          ) as Array<{ affected: number }>;
          affected = rows[0]?.affected ?? 0;
        } else if (policy.action === RetentionAction.DELETE) {
          const rows = await manager.query(
            `WITH affected AS (
               DELETE FROM ${table} WHERE workspace_id = $1 AND created_at < $2 RETURNING 1
             ) SELECT count(*)::int AS affected FROM affected`,
            [workspaceId, cutoff],
          ) as Array<{ affected: number }>;
          affected = rows[0]?.affected ?? 0;
        } else {
          const assignments = table === 'audit_logs'
            ? `actor_id = NULL, ip_address = NULL, metadata = '{}'::jsonb`
            : `payload = '{}'::jsonb, last_error = NULL, metadata = '{}'::jsonb, updated_at = now()`;
          const rows = await manager.query(
            `WITH affected AS (
               UPDATE ${table} SET ${assignments} WHERE workspace_id = $1 AND created_at < $2 RETURNING 1
             ) SELECT count(*)::int AS affected FROM affected`,
            [workspaceId, cutoff],
          ) as Array<{ affected: number }>;
          affected = rows[0]?.affected ?? 0;
        }
        results.push({ resourceType: policy.resourceType, action: policy.action, cutoff: cutoff.toISOString(), affected });
      }
      await this.audit(manager, workspaceId, userId, 'compliance.retention_applied', 'workspace', workspaceId, { dryRun, results });
      return { dryRun, appliedAt: new Date().toISOString(), results };
    });
  }

  exportAuditLogs(workspaceId: string, userId: string, dto: ExportAuditLogDto) {
    const from = dto.from ? new Date(dto.from) : null;
    const to = dto.to ? new Date(dto.to) : null;
    if (from && to && from.getTime() > to.getTime()) throw new BadRequestException('from must be before to');
    const limit = dto.limit ?? 500;
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const records: Array<Record<string, unknown>> = await manager.query(
        `SELECT id, workspace_id as "workspaceId", actor_id as "actorId", action,
                resource_type as "resourceType", resource_id as "resourceId", metadata,
                ip_address as "ipAddress", created_at as "createdAt"
         FROM audit_logs
         WHERE workspace_id = $1
           AND ($2::timestamptz IS NULL OR created_at >= $2)
           AND ($3::timestamptz IS NULL OR created_at <= $3)
         ORDER BY created_at DESC
         LIMIT $4`,
        [workspaceId, from, to, limit],
      );
      await this.audit(manager, workspaceId, userId, 'compliance.audit_exported', 'audit_log', null, {
        count: records.length,
        from: from?.toISOString() ?? null,
        to: to?.toISOString() ?? null,
        limit,
      });
      return {
        exportedAt: new Date().toISOString(),
        from: from?.toISOString() ?? null,
        to: to?.toISOString() ?? null,
        count: records.length,
        records,
      };
    });
  }

  private async emit(
    manager: EntityManager,
    workspaceId: string,
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    payload: Record<string, unknown>,
  ) {
    await manager.getRepository(OutboxEvent).insert({
      workspaceId,
      eventType,
      aggregateType,
      aggregateId,
      payload: payload as any,
      publishedAt: null,
      processedAt: null,
      attempts: 0,
      lastError: null,
      deadLetteredAt: null,
      deadLetterReason: null,
      createdAt: new Date(),
    });
  }

  private async audit(
    manager: EntityManager,
    workspaceId: string,
    actorId: string,
    action: string,
    resourceType: string,
    resourceId: string | null,
    metadata: Record<string, unknown>,
  ) {
    await manager.getRepository(AuditLog).insert({
      workspaceId,
      actorId,
      action,
      resourceType,
      resourceId,
      metadata: metadata as any,
      ipAddress: null,
    });
  }
}
