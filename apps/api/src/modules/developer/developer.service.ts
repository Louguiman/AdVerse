import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  ApiKey,
  ApiKeyStatus,
  AuditLog,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { generateApiKey } from '../../common/auth/api-key';
import { hasPermission } from '../../common/authz/permissions';
import type { CreateApiKeyDto } from './dto/create-api-key.dto';

const SCOPE_PATTERN = /^[a-z][a-z0-9_.-]{0,79}$/;

@Injectable()
export class DeveloperService {
  constructor(private readonly dataSource: DataSource) {}

  listApiKeys(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const keys = await manager.getRepository(ApiKey).find({
        where: { workspaceId },
        order: { createdAt: 'DESC' },
      });
      return keys.map((key) => this.sanitize(key));
    });
  }

  async createApiKey(workspaceId: string, dto: CreateApiKeyDto, userId: string, actorPermissions: string[]) {
    this.assertGrantableScopes(dto.scopes, actorPermissions);
    if (dto.expiresAt && new Date(dto.expiresAt).getTime() <= Date.now()) {
      throw new BadRequestException('API key expiry must be in the future');
    }
    const generated = generateApiKey();
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(ApiKey);
      const saved = await repository.save(repository.create({
        workspaceId,
        name: dto.name,
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        scopes: dto.scopes,
        status: ApiKeyStatus.ACTIVE,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        lastUsedAt: null,
        createdBy: userId,
        revokedAt: null,
        metadata: dto.metadata ?? {},
      }));
      await this.audit(manager, workspaceId, userId, 'developer.api_key.created', 'api_key', saved.id, {
        name: saved.name,
        keyPrefix: saved.keyPrefix,
        scopes: saved.scopes,
      });
      await this.emit(manager, workspaceId, 'developer.api_key.created', 'api_key', saved.id, {
        workspaceId,
        apiKeyId: saved.id,
        keyPrefix: saved.keyPrefix,
        scopes: saved.scopes,
      });
      return { ...this.sanitize(saved), token: generated.token };
    });
  }

  revokeApiKey(workspaceId: string, apiKeyId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(ApiKey);
      const key = await repository.findOne({ where: { id: apiKeyId, workspaceId } });
      if (!key) throw new NotFoundException('API key not found');
      if (key.status === ApiKeyStatus.REVOKED) return this.sanitize(key);
      key.status = ApiKeyStatus.REVOKED;
      key.revokedAt = new Date();
      const saved = await repository.save(key);
      await this.audit(manager, workspaceId, userId, 'developer.api_key.revoked', 'api_key', saved.id, {
        name: saved.name,
        keyPrefix: saved.keyPrefix,
      });
      await this.emit(manager, workspaceId, 'developer.api_key.revoked', 'api_key', saved.id, {
        workspaceId,
        apiKeyId: saved.id,
        keyPrefix: saved.keyPrefix,
      });
      return this.sanitize(saved);
    });
  }

  private assertGrantableScopes(scopes: string[], actorPermissions: string[]) {
    for (const scope of scopes) {
      if (scope === '*') {
        if (!actorPermissions.includes('*')) throw new ForbiddenException('Cannot grant wildcard API key scope');
        continue;
      }
      if (!SCOPE_PATTERN.test(scope)) throw new BadRequestException(`Invalid API key scope: ${scope}`);
      if (!hasPermission(actorPermissions, scope)) throw new ForbiddenException(`Cannot grant API key scope: ${scope}`);
    }
  }

  private sanitize(key: ApiKey) {
    return {
      id: key.id,
      workspaceId: key.workspaceId,
      name: key.name,
      keyPrefix: key.keyPrefix,
      scopes: key.scopes,
      status: key.status,
      expiresAt: key.expiresAt,
      lastUsedAt: key.lastUsedAt,
      createdBy: key.createdBy,
      revokedAt: key.revokedAt,
      metadata: key.metadata,
      createdAt: key.createdAt,
      updatedAt: key.updatedAt,
    };
  }

  private async audit(
    manager: EntityManager,
    workspaceId: string,
    actorId: string,
    action: string,
    resourceType: string,
    resourceId: string,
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
}
