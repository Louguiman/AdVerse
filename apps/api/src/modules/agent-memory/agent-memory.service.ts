import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager, FindOptionsWhere, IsNull } from 'typeorm';
import {
  AGENT_MEMORY_EMBEDDING_DIMENSIONS,
  AGENT_MEMORY_EMBEDDING_MODEL,
  AgentMemoryAccessLog,
  AgentMemoryEmbedding,
  AgentMemoryItem,
  AgentMemorySource,
  AgentMemoryVersion,
  AuditLog,
  OutboxEvent,
  createLocalHashEmbedding,
  vectorToPgVectorLiteral,
  withWorkspaceContext,
} from '@adverse/database';
import { assessUntrustedText } from '@adverse/agent-policy';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import { CreateAgentMemoryItemDto } from './dto/create-agent-memory-item.dto';
import { CreateAgentMemoryVersionDto } from './dto/create-agent-memory-version.dto';
import { ListAgentMemoryAccessDto } from './dto/list-agent-memory-access.dto';
import { ListAgentMemoryDto } from './dto/list-agent-memory.dto';
import { QueryAgentMemoryDto } from './dto/query-agent-memory.dto';

const SENSITIVITY_RANK: Record<string, number> = {
  public: 0,
  internal: 1,
  confidential: 2,
  restricted: 3,
};
type MemoryWrite = {
  content: string;
  confidence?: number;
  freshnessAt?: string;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
  provenance?: Record<string, unknown>;
  sourceType?: string;
  sourceId?: string;
  sourceUri?: string;
  sourceLabel?: string;
};

function sanitizeContent(content: string): string {
  return assessUntrustedText(content).sanitized;
}

function contentHash(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

function confidenceValue(value?: number): string {
  return (value ?? 0.5).toFixed(5);
}

function dateOrNull(value?: string): Date | null {
  return value ? new Date(value) : null;
}

function assessMemoryWrite(write: MemoryWrite): { content: string; signals: string[] } {
  const content = requireContent(write.content);
  const fields: Array<[string, string | Record<string, unknown> | undefined]> = [
    ['content', content],
    ['metadata', write.metadata],
    ['provenance', write.provenance],
    ['sourceType', write.sourceType],
    ['sourceId', write.sourceId],
    ['sourceUri', write.sourceUri],
    ['sourceLabel', write.sourceLabel],
  ];
  const signals: string[] = [];
  for (const [field, value] of fields) {
    if (value == null) continue;
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    for (const signal of assessUntrustedText(text, { maxLength: 20000 }).signals) {
      signals.push(`${field}:${signal}`);
    }
  }
  return { content, signals };
}

function requireContent(content: string): string {
  const sanitized = sanitizeContent(content);
  if (!sanitized) throw new BadRequestException('Memory content must not be empty');
  return sanitized;
}

@Injectable()
export class AgentMemoryService {
  constructor(private readonly dataSource: DataSource) {}

  async createItem(workspaceId: string, dto: CreateAgentMemoryItemDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const { content, signals } = assessMemoryWrite(dto);
      const repo = manager.getRepository(AgentMemoryItem);
      const where: FindOptionsWhere<AgentMemoryItem> = {
        workspaceId,
        key: dto.key,
        assetId: dto.assetId ?? IsNull(),
      };
      const existing = await repo.findOne({ where });
      if (existing) throw new BadRequestException('Memory item key already exists for this asset');

      const injectionSignals = signals;
      const promptInjectionSuspected = injectionSignals.length > 0;
      const status = promptInjectionSuspected ? 'archived' : 'active';
      const item = await repo.save(repo.create({
        workspaceId,
        key: dto.key,
        kind: dto.kind ?? 'fact',
        content,
        sensitivity: dto.sensitivity ?? 'internal',
        assetType: dto.assetType ?? null,
        assetId: dto.assetId ?? null,
        confidence: confidenceValue(dto.confidence),
        freshnessAt: dateOrNull(dto.freshnessAt) ?? new Date(),
        expiresAt: dateOrNull(dto.expiresAt),
        status,
        metadata: {
          ...(dto.metadata ?? {}),
          ingestion: 'api',
          promptInjectionSafe: !promptInjectionSuspected,
          promptInjectionSuspected,
          ...(promptInjectionSuspected ? { promptInjectionSignals: injectionSignals } : {}),
        },
        provenance: dto.provenance ?? {},
        contentHash: contentHash(content),
        createdBy: actorId ?? null,
        deletedAt: null,
      }));

      await this.writeVersion(manager, workspaceId, item, {
        ...dto,
        content,
        metadata: {
          ...(dto.metadata ?? {}),
          promptInjectionSuspected,
          promptInjectionSignals: injectionSignals,
        },
      }, actorId, 1, promptInjectionSuspected ? { promptInjectionSuspected: true, promptInjectionSignals: injectionSignals } : {});
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_memory_item.created',
        resourceType: 'agent_memory_item',
        resourceId: item.id,
        metadata: { key: item.key, kind: item.kind, sensitivity: item.sensitivity, status, promptInjectionSuspected },
      });
      await manager.getRepository(OutboxEvent).insert({
        workspaceId,
        eventType: 'agent.memory_item.created',
        aggregateType: 'agent_memory_item',
        aggregateId: item.id,
        payload: { itemId: item.id, key: item.key, kind: item.kind, status, promptInjectionSuspected },
      });
      return item;
    });
  }

  async listItems(workspaceId: string, query: ListAgentMemoryDto, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (manager) => {
      const where: FindOptionsWhere<AgentMemoryItem> = { workspaceId, deletedAt: IsNull() };
      if (query.key) where.key = query.key;
      if (query.kind) where.kind = query.kind;
      if (query.sensitivity) where.sensitivity = query.sensitivity;
      if (query.assetType) where.assetType = query.assetType;
      if (query.assetId) where.assetId = query.assetId;
      return manager.getRepository(AgentMemoryItem).findAndCount({
        where,
        ...findOptionsForPagination(pagination),
      });
    });
  }

  async getItem(workspaceId: string, itemId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (manager) => {
      const item = await manager.getRepository(AgentMemoryItem).findOne({
        where: { id: itemId, workspaceId, deletedAt: IsNull() },
      });
      if (!item) throw new NotFoundException('Memory item not found');
      const versions = await manager.getRepository(AgentMemoryVersion).find({
        where: { workspaceId, itemId, deletedAt: IsNull() },
        order: { version: 'DESC' },
      });
      const sources = await manager.getRepository(AgentMemorySource).find({
        where: { workspaceId, itemId, deletedAt: IsNull() },
        order: { createdAt: 'DESC' },
      });
      const accessLogs = await manager.getRepository(AgentMemoryAccessLog).find({
        where: { workspaceId, itemId },
        order: { createdAt: 'DESC' },
        take: 20,
      });
      return { item, versions, sources, accessLogs };
    });
  }

  async addVersion(workspaceId: string, itemId: string, dto: CreateAgentMemoryVersionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(AgentMemoryItem);
      const item = await repo.findOne({ where: { id: itemId, workspaceId, deletedAt: IsNull() } });
      if (!item) throw new NotFoundException('Memory item not found');
      const versionRepo = manager.getRepository(AgentMemoryVersion);
      const latest = await versionRepo.findOne({
        where: { workspaceId, itemId, deletedAt: IsNull() },
        order: { version: 'DESC' },
      });
      const { content, signals } = assessMemoryWrite(dto);
      const nextVersion = (latest?.version ?? 0) + 1;
      const injectionSignals = signals;
      const promptInjectionSuspected = injectionSignals.length > 0;
      const conflict = latest && latest.contentHash !== contentHash(content)
        ? { conflict: true, supersedesVersion: latest.version, ...(promptInjectionSuspected ? { promptInjectionSuspected: true, promptInjectionSignals: injectionSignals } : {}) }
        : (promptInjectionSuspected ? { promptInjectionSuspected: true, promptInjectionSignals: injectionSignals } : {});
      const hasConflict = 'conflict' in conflict && conflict.conflict;
      const version = await this.writeVersion(
        manager,
        workspaceId,
        item,
        {
          ...dto,
          content,
          metadata: {
            ...(dto.metadata ?? {}),
            promptInjectionSuspected,
            promptInjectionSignals: injectionSignals,
          },
        },
        actorId,
        nextVersion,
        conflict,
      );
      await repo.update({ id: itemId, workspaceId }, {
        content,
        contentHash: version.contentHash,
        confidence: version.confidence,
        freshnessAt: version.freshnessAt,
        expiresAt: version.expiresAt,
        sensitivity: version.sensitivity,
        status: promptInjectionSuspected ? 'archived' : item.status,
        metadata: {
          ...(item.metadata ?? {}),
          ...(dto.metadata ?? {}),
          conflict: hasConflict,
          promptInjectionSafe: !promptInjectionSuspected,
          promptInjectionSuspected,
          ...(promptInjectionSuspected ? { promptInjectionSignals: injectionSignals } : {}),
        },
      });
      if (hasConflict) {
        await manager.getRepository(AuditLog).insert({
          workspaceId,
          actorId: actorId ?? null,
          action: 'agent_memory.conflict_recorded',
          resourceType: 'agent_memory_item',
          resourceId: itemId,
          metadata: conflict,
        });
      }
      if (promptInjectionSuspected) {
        await manager.getRepository(OutboxEvent).insert({
          workspaceId,
          eventType: 'agent.memory_quarantined',
          aggregateType: 'agent_memory_item',
          aggregateId: itemId,
          payload: { itemId, version: version.version, reason: 'prompt_injection_suspected' },
        });
      }
      return version;
    });
  }

  async setStatus(workspaceId: string, itemId: string, status: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const repo = manager.getRepository(AgentMemoryItem);
      const item = await repo.findOne({ where: { id: itemId, workspaceId, deletedAt: IsNull() } });
      if (!item) throw new NotFoundException('Memory item not found');
      if (status === 'active' && (item.metadata?.promptInjectionSuspected === true || item.metadata?.promptInjectionSafe === false)) {
        throw new BadRequestException('Quarantined memory item cannot be activated');
      }
      item.status = status;
      const saved = await repo.save(item);
      await manager.getRepository(AuditLog).insert({
        workspaceId,
        actorId: actorId ?? null,
        action: 'agent_memory_item.status_changed',
        resourceType: 'agent_memory_item',
        resourceId: itemId,
        metadata: { status },
      });
      return saved;
    });
  }

  async query(workspaceId: string, dto: QueryAgentMemoryDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (manager) => {
      const query = requireContent(dto.query);
      const maxSensitivity = SENSITIVITY_RANK[dto.maxSensitivity ?? 'restricted'];
      const limit = dto.limit ?? 10;
      const results = await manager.query(
        `SELECT i.id, i.key, i.kind, i.content, i.sensitivity,
                i.asset_type AS "assetType", i.asset_id::text AS "assetId",
                i.confidence::text AS confidence, i.freshness_at AS "freshnessAt",
                i.expires_at AS "expiresAt", i.provenance, i.metadata,
                e.embedding <=> $1::vector AS distance
         FROM agent_memory_items i
         LEFT JOIN agent_memory_embeddings e
           ON e.workspace_id = i.workspace_id AND e.item_id = i.id AND e.version = (
             SELECT MAX(v.version) FROM agent_memory_versions v
             WHERE v.workspace_id = i.workspace_id AND v.item_id = i.id AND v.deleted_at IS NULL
           )
         WHERE i.workspace_id = $2
           AND i.deleted_at IS NULL
            AND i.status = 'active'
            AND i.kind IN ('fact','evidence')
            AND COALESCE((i.metadata->>'promptInjectionSafe')::boolean, true)
            AND COALESCE((i.metadata->>'promptInjectionSuspected')::boolean, false) = false
            AND (i.expires_at IS NULL OR i.expires_at > now())
           AND ($3::text IS NULL OR i.asset_type = $3)
           AND ($4::uuid IS NULL OR i.asset_id = $4)
           AND CASE $5::int
                 WHEN 0 THEN i.sensitivity = 'public'
                 WHEN 1 THEN i.sensitivity IN ('public','internal')
                 WHEN 2 THEN i.sensitivity IN ('public','internal','confidential')
                 ELSE true
               END
         ORDER BY (e.embedding IS NULL) ASC, e.embedding <=> $1::vector ASC,
                  i.freshness_at DESC NULLS LAST, i.confidence DESC
         LIMIT $6`,
        [vectorToPgVectorLiteral(createLocalHashEmbedding(query)), workspaceId, dto.assetType ?? null, dto.assetId ?? null, maxSensitivity, limit],
      ) as Array<{ id: string; key: string; kind: string; sensitivity: string }>;

      const deniedBySensitivity = await manager.query(
        `SELECT i.id, i.sensitivity FROM agent_memory_items i
         WHERE i.workspace_id = $1 AND i.deleted_at IS NULL AND i.status = 'active'
           AND i.kind IN ('fact','evidence')
           AND ($2::text IS NULL OR i.asset_type = $2)
           AND ($3::uuid IS NULL OR i.asset_id = $3)
           AND NOT (CASE $4::int
                 WHEN 0 THEN i.sensitivity = 'public'
                 WHEN 1 THEN i.sensitivity IN ('public','internal')
                 WHEN 2 THEN i.sensitivity IN ('public','internal','confidential')
                 ELSE false
               END)
         ORDER BY i.created_at DESC
         LIMIT 50`,
        [workspaceId, dto.assetType ?? null, dto.assetId ?? null, maxSensitivity],
      ) as Array<{ id: string; sensitivity: string }>;
      const instructions = await manager.query(
        `SELECT i.id FROM agent_memory_items i
         WHERE i.workspace_id = $1 AND i.deleted_at IS NULL AND i.status = 'active' AND i.kind = 'instruction'
         ORDER BY i.created_at DESC
         LIMIT 50`,
        [workspaceId],
      ) as Array<{ id: string }>;
      const quarantined = await manager.query(
        `SELECT i.id, i.metadata FROM agent_memory_items i
          WHERE i.workspace_id = $1 AND i.deleted_at IS NULL AND i.status = 'active'
            AND i.kind IN ('fact','evidence')
            AND (
              COALESCE((i.metadata->>'promptInjectionSuspected')::boolean, false) = true
              OR COALESCE((i.metadata->>'promptInjectionSafe')::boolean, true) = false
            )
            AND ($2::text IS NULL OR i.asset_type = $2)
            AND ($3::uuid IS NULL OR i.asset_id = $3)
          ORDER BY i.created_at DESC
          LIMIT 50`,
        [workspaceId, dto.assetType ?? null, dto.assetId ?? null],
      ) as Array<{ id: string; metadata?: { promptInjectionSignals?: string[] } }>;

      for (const row of deniedBySensitivity) {
        await this.logAccess(manager, workspaceId, row.id, dto, actorId, 'denied', 'sensitivity_filter', { sensitivity: row.sensitivity });
      }
      for (const row of instructions) {
        await this.logAccess(manager, workspaceId, row.id, dto, actorId, 'denied', 'instruction_excluded', {});
      }
      for (const row of quarantined) {
        await this.logAccess(manager, workspaceId, row.id, dto, actorId, 'denied', 'quarantine_excluded', {
          signals: row.metadata?.promptInjectionSignals ?? [],
        });
      }
      for (const row of results) {
        await this.logAccess(manager, workspaceId, row.id, dto, actorId, 'allowed', 'retrieved', {
          key: row.key,
          kind: row.kind,
          sensitivity: row.sensitivity,
        });
      }
      return {
        query,
        filters: {
          assetType: dto.assetType ?? null,
          assetId: dto.assetId ?? null,
          maxSensitivity: dto.maxSensitivity ?? 'restricted',
        },
        results,
      };
    });
  }

  async listAccessLogs(workspaceId: string, query: ListAgentMemoryAccessDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (manager) => {
      const where: FindOptionsWhere<AgentMemoryAccessLog> = { workspaceId };
      if (query.itemId) where.itemId = query.itemId;
      return manager.getRepository(AgentMemoryAccessLog).find({
        where,
        order: { createdAt: 'DESC' },
        take: query.limit ?? 50,
      });
    });
  }

  private async writeVersion(
    manager: EntityManager,
    workspaceId: string,
    item: AgentMemoryItem,
    payload: MemoryWrite,
    actorId: string | undefined,
    version: number,
    conflict: Record<string, unknown> = {},
  ) {
    const content = requireContent(payload.content);
    const contentHashValue = contentHash(content);
    const versionRepo = manager.getRepository(AgentMemoryVersion);
    const saved = await versionRepo.save(versionRepo.create({
      workspaceId,
      itemId: item.id,
      version,
      kind: item.kind,
      content,
      contentHash: contentHashValue,
      sensitivity: item.sensitivity,
      confidence: confidenceValue(payload.confidence),
      freshnessAt: dateOrNull(payload.freshnessAt) ?? new Date(),
      expiresAt: dateOrNull(payload.expiresAt),
      metadata: { ...(payload.metadata ?? {}), ...conflict, untrusted: true },
      provenance: payload.provenance ?? {},
      changedBy: actorId ?? null,
      deletedAt: null,
    }));

    const embeddingRepo = manager.getRepository(AgentMemoryEmbedding);
    await embeddingRepo.save(embeddingRepo.create({
      workspaceId,
      itemId: item.id,
      version,
      model: AGENT_MEMORY_EMBEDDING_MODEL,
      dimensions: AGENT_MEMORY_EMBEDDING_DIMENSIONS,
      embedding: createLocalHashEmbedding(content),
      deletedAt: null,
    }));

    if (payload.sourceType) {
      const sourceRepo = manager.getRepository(AgentMemorySource);
      await sourceRepo.save(sourceRepo.create({
        workspaceId,
        itemId: item.id,
        sourceType: payload.sourceType,
        sourceId: payload.sourceId ?? null,
        uri: payload.sourceUri ?? null,
        label: payload.sourceLabel ?? null,
        contentHash: contentHashValue,
        metadata: payload.provenance ?? {},
        deletedAt: null,
      }));
    }

    await manager.getRepository(AuditLog).insert({
      workspaceId,
      actorId: actorId ?? null,
      action: 'agent_memory_version.created',
      resourceType: 'agent_memory_item',
      resourceId: item.id,
      metadata: { version, hash: contentHashValue, ...conflict },
    });
    return saved;
  }

  private async logAccess(
    manager: EntityManager,
    workspaceId: string,
    itemId: string | null,
    dto: QueryAgentMemoryDto,
    actorId: string | undefined,
    decision: 'allowed' | 'denied',
    reason: string,
    metadata: Record<string, unknown>,
  ) {
    const repo = manager.getRepository(AgentMemoryAccessLog);
    await repo.save(repo.create({
      workspaceId,
      itemId,
      actorId: actorId ?? null,
      agentId: dto.agentId ?? null,
      runId: dto.runId ?? null,
      action: 'memory.query',
      decision,
      reason,
      metadata,
    }));
  }
}
