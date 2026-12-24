import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import {
  ApiKey,
  ApiKeyStatus,
  AuditLog,
  OutboxEvent,
  WebhookDelivery,
  WebhookDeliveryStatus,
  WebhookEndpoint,
  WebhookEndpointStatus,
  withWorkspaceContext,
} from '@adverse/database';
import { generateApiKey } from '../../common/auth/api-key';
import { hasPermission } from '../../common/authz/permissions';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import type { CreateApiKeyDto } from './dto/create-api-key.dto';
import type { CreateWebhookEndpointDto, ListWebhookDeliveriesDto, UpdateWebhookEndpointDto } from './dto/webhook.dto';
import { assertSafeWebhookUrl } from './webhook-url';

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

  listWebhookEndpoints(workspaceId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) =>
      manager.getRepository(WebhookEndpoint).find({ where: { workspaceId }, order: { createdAt: 'DESC' } }),
    );
  }

  async createWebhookEndpoint(workspaceId: string, dto: CreateWebhookEndpointDto, userId: string) {
    await assertSafeWebhookUrl(dto.url);
    try {
      return await withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
        const repository = manager.getRepository(WebhookEndpoint);
        const saved = await repository.save(repository.create({
          workspaceId,
          name: dto.name,
          url: dto.url,
          secretRef: dto.secretRef,
          events: dto.events,
          status: WebhookEndpointStatus.ACTIVE,
          createdBy: userId,
          metadata: {},
        }));
        await this.audit(manager, workspaceId, userId, 'developer.webhook_endpoint.created', 'webhook_endpoint', saved.id, {
          name: saved.name,
          url: saved.url,
          events: saved.events,
        });
        return saved;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Webhook endpoint name already exists');
      throw error;
    }
  }

  async updateWebhookEndpoint(workspaceId: string, webhookId: string, dto: UpdateWebhookEndpointDto, userId: string) {
    if (dto.url !== undefined) await assertSafeWebhookUrl(dto.url);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const repository = manager.getRepository(WebhookEndpoint);
      const endpoint = await repository.findOne({ where: { id: webhookId, workspaceId } });
      if (!endpoint) throw new NotFoundException('Webhook endpoint not found');
      if (dto.name !== undefined) endpoint.name = dto.name;
      if (dto.url !== undefined) endpoint.url = dto.url;
      if (dto.secretRef !== undefined) endpoint.secretRef = dto.secretRef;
      if (dto.events !== undefined) endpoint.events = dto.events;
      if (dto.status !== undefined) endpoint.status = dto.status;
      const saved = await repository.save(endpoint);
      await this.audit(manager, workspaceId, userId, 'developer.webhook_endpoint.updated', 'webhook_endpoint', saved.id, {
        status: saved.status,
        events: saved.events,
      });
      return saved;
    });
  }

  listWebhookDeliveries(workspaceId: string, userId: string, dto: ListWebhookDeliveriesDto, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, (manager) => {
      const where: Record<string, unknown> = { workspaceId };
      if (dto.endpointId) where.endpointId = dto.endpointId;
      if (dto.status) where.status = dto.status;
      return manager.getRepository(WebhookDelivery).findAndCount({
        where,
        ...findOptionsForPagination(pagination),
      });
    });
  }

  queueTestWebhookDelivery(workspaceId: string, webhookId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const endpoint = await manager.getRepository(WebhookEndpoint).findOne({ where: { id: webhookId, workspaceId } });
      if (!endpoint) throw new NotFoundException('Webhook endpoint not found');
      if (endpoint.status !== WebhookEndpointStatus.ACTIVE) throw new ConflictException('Webhook endpoint is disabled');
      return this.queueWebhookDelivery(manager, endpoint, 'developer.webhook.test', { message: 'ADVERSE webhook test', endpointId: endpoint.id }, null, userId);
    });
  }

  redeliverWebhookDelivery(workspaceId: string, deliveryId: string, userId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId }, async (manager) => {
      const delivery = await manager.getRepository(WebhookDelivery).findOne({ where: { id: deliveryId, workspaceId } });
      if (!delivery) throw new NotFoundException('Webhook delivery not found');
      const endpoint = await manager.getRepository(WebhookEndpoint).findOne({ where: { id: delivery.endpointId, workspaceId } });
      if (!endpoint) throw new NotFoundException('Webhook endpoint not found');
      return this.queueWebhookDelivery(manager, endpoint, delivery.eventType, delivery.payload, delivery.id, userId);
    });
  }

  private async queueWebhookDelivery(
    manager: EntityManager,
    endpoint: WebhookEndpoint,
    eventType: string,
    payload: Record<string, unknown>,
    replayOfId: string | null,
    userId: string,
  ) {
    const repository = manager.getRepository(WebhookDelivery);
    const delivery = await repository.save(repository.create({
      workspaceId: endpoint.workspaceId,
      endpointId: endpoint.id,
      eventType,
      payload,
      status: WebhookDeliveryStatus.PENDING,
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAt: new Date(),
      lastError: null,
      responseStatus: null,
      deliveredAt: null,
      replayOfId,
      metadata: {},
    }));
    await this.audit(manager, endpoint.workspaceId, userId, 'developer.webhook.delivery_queued', 'webhook_delivery', delivery.id, {
      endpointId: endpoint.id,
      eventType,
      replayOfId,
    });
    await this.emit(manager, endpoint.workspaceId, 'developer.webhook.delivery_requested', 'webhook_delivery', delivery.id, {
      workspaceId: endpoint.workspaceId,
      deliveryId: delivery.id,
      endpointId: endpoint.id,
      eventType,
    });
    return delivery;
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


function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const code = (error.driverError as { code?: string } | undefined)?.code;
  return code === '23505';
}
