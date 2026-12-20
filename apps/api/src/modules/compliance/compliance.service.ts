import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AuditLog,
  RetentionAction,
  RetentionPolicy,
  RetentionPolicyStatus,
  withWorkspaceContext,
} from '@adverse/database';
import type { ExportAuditLogDto } from './dto/export-audit-log.dto';
import type { UpsertRetentionPolicyDto } from './dto/upsert-retention-policy.dto';

const RESOURCE_TYPE_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;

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
