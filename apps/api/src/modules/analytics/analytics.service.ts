import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Between, DataSource, EntityManager, IsNull, QueryFailedError } from 'typeorm';
import {
  AnalyticsAggregate,
  AnalyticsConnection,
  AnalyticsEventEnvelope,
  AnalyticsEventStatus,
  AnalyticsIngestionError,
  AnalyticsIngestionJob,
  AnalyticsIngestionJobStatus,
  AnalyticsMetricDefinition,
  AnalyticsMetricStatus,
  AnalyticsMetricValueType,
  AnalyticsSchema,
  AnalyticsSchemaStatus,
  AnalyticsSource,
  AnalyticsSourceKind,
  AnalyticsSourceStatus,
  AnalyticsStream,
  AnalyticsStreamStatus,
  Asset,
  AuditLog,
  OutboxEvent,
  withWorkspaceContext,
} from '@adverse/database';
import { findOptionsForPagination, type ResolvedPagination } from '../../common/pagination/pagination';
import { AnalyticsAggregateQueryDto } from './dto/analytics-aggregate-query.dto';
import { CollectAnalyticsEventsDto } from './dto/collect-analytics-events.dto';
import { CreateAnalyticsConnectionDto } from './dto/create-analytics-connection.dto';
import { CreateAnalyticsIngestionJobDto } from './dto/create-analytics-ingestion-job.dto';
import { CreateAnalyticsMetricDefinitionDto } from './dto/create-analytics-metric-definition.dto';
import { CreateAnalyticsSchemaDto } from './dto/create-analytics-schema.dto';
import { CreateAnalyticsSourceDto } from './dto/create-analytics-source.dto';
import { CreateAnalyticsStreamDto } from './dto/create-analytics-stream.dto';
import { IngestAnalyticsEventDto } from './dto/ingest-analytics-event.dto';

const SENSITIVE_KEYS = new Set([
  'password', 'secret', 'token', 'authorization', 'apikey', 'accesskey', 'privatekey',
  'ssn', 'email', 'emailaddress', 'phone', 'phonenumber', 'address', 'ipaddress',
  'dateofbirth', 'creditcard', 'cardnumber', 'cvv', 'iban', 'cookie', 'sessionid',
]);

const DEFAULT_ALLOWED_KEYS = [
  'path', 'url', 'route', 'page', 'title', 'value', 'amount', 'metrickey', 'currency',
  'category', 'label', 'durationms', 'status', 'reason', 'device', 'country', 'language',
  'result', 'streamkey', 'sourcekey',
];

@Injectable()
export class AnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  private async audit(manager: EntityManager, workspaceId: string, actorId: string | undefined, action: string, resourceType: string, resourceId: string, metadata: Record<string, unknown>) {
    await manager.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action, resourceType, resourceId, metadata: metadata as any } as any);
  }

  private async emit(manager: EntityManager, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    await manager.getRepository(OutboxEvent).insert({ workspaceId, eventType, aggregateType, aggregateId, payload: payload as any } as any);
  }

  private isConflict(error: unknown) {
    return error instanceof QueryFailedError && (error.driverError as { code?: string } | undefined)?.code === '23505';
  }

  private conflict(action: string, error: unknown): never {
    if (this.isConflict(error)) throw new ConflictException(`${action} already exists`);
    throw error;
  }

  private assertNoSensitivePayload(payload: Record<string, unknown>) {
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        for (const item of value) visit(item);
        return;
      }
      if (value && typeof value === 'object') {
        for (const [key, nested] of Object.entries(value)) {
          if (SENSITIVE_KEYS.has(key.toLowerCase().replace(/[^a-z]/g, ''))) {
            throw new BadRequestException('Analytics payload must not contain sensitive fields');
          }
          visit(nested);
        }
      }
    };
    visit(payload);
  }

  private normalizeKey(key: string) {
    return key.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private looksSensitiveValue(value: string) {
    const trimmed = value.trim();
    return trimmed.includes('@')
      || /^\+?\d[\d\s().-]{7,}$/.test(trimmed)
      || /\b(?:sk|pk|ghp|AIza)[A-Za-z0-9_-]{10,}/.test(trimmed);
  }

  private sanitizeValue(value: unknown, allowed: Set<string>, depth: number): unknown {
    if (typeof value === 'string') return this.looksSensitiveValue(value) ? undefined : value.slice(0, 256);
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'boolean') return value;
    if (Array.isArray(value)) {
      return value.slice(0, 20).map((item) => this.sanitizeValue(item, allowed, depth + 1)).filter((item) => item !== undefined);
    }
    if (value && typeof value === 'object' && depth < 3) {
      return this.sanitizeObject(value as Record<string, unknown>, allowed, depth + 1);
    }
    return undefined;
  }

  private sanitizeObject(payload: Record<string, unknown>, allowed: Set<string>, depth: number): Record<string, unknown> {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload)) {
      const normalized = this.normalizeKey(key);
      if (!allowed.has(normalized) || SENSITIVE_KEYS.has(normalized)) continue;
      const sanitized = this.sanitizeValue(value, allowed, depth);
      if (sanitized !== undefined) output[key] = sanitized;
    }
    return output;
  }

  private sanitizePayload(payload: Record<string, unknown>, allowedKeys?: unknown) {
    const keys = Array.isArray(allowedKeys)
      ? allowedKeys.filter((key): key is string => typeof key === 'string')
      : DEFAULT_ALLOWED_KEYS;
    return this.sanitizeObject(payload, new Set(keys.map((key) => this.normalizeKey(key))), 0);
  }

  listMetricDefinitions(workspaceId: string, status?: AnalyticsMetricStatus) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsMetricDefinition).find({ where: { workspaceId, ...(status ? { status } : {}) } as any, order: { key: 'ASC', version: 'DESC' } }),
    );
  }

  createMetricDefinition(workspaceId: string, dto: CreateAnalyticsMetricDefinitionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(AnalyticsMetricDefinition).save({
          workspaceId, key: dto.key, version: dto.version, name: dto.name,
          description: dto.description ?? null, unit: dto.unit ?? 'count',
          valueType: dto.valueType ?? AnalyticsMetricValueType.NUMBER,
          aggregation: dto.aggregation ?? 'sum', dimensions: dto.dimensions ?? [],
          jsonSchema: dto.jsonSchema ?? {}, status: dto.status ?? AnalyticsMetricStatus.DRAFT,
          metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
          activatedAt: dto.status === AnalyticsMetricStatus.ACTIVE ? new Date() : null,
        });
        await this.audit(m, workspaceId, actorId, 'analytics.metric_definition_created', 'analytics_metric_definition', row.id, { key: row.key, version: row.version });
        await this.emit(m, workspaceId, 'analytics.metric_definition_created', 'analytics_metric_definition', row.id, { workspaceId, metricDefinitionId: row.id, key: row.key, version: row.version });
        return row;
      } catch (error) {
        this.conflict('Metric definition', error);
      }
    });
  }

  activateMetricDefinition(workspaceId: string, metricDefinitionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const target = await m.getRepository(AnalyticsMetricDefinition).findOne({ where: { id: metricDefinitionId, workspaceId } as any });
      if (!target) throw new NotFoundException('Metric definition not found');
      await m.getRepository(AnalyticsMetricDefinition).update(
        { workspaceId, key: target.key, status: AnalyticsMetricStatus.ACTIVE } as any,
        { status: AnalyticsMetricStatus.DEPRECATED },
      );
      target.status = AnalyticsMetricStatus.ACTIVE;
      target.activatedAt = new Date();
      const row = await m.getRepository(AnalyticsMetricDefinition).save(target);
      await this.audit(m, workspaceId, actorId, 'analytics.metric_definition_activated', 'analytics_metric_definition', row.id, { key: row.key, version: row.version });
      await this.emit(m, workspaceId, 'analytics.metric_definition_activated', 'analytics_metric_definition', row.id, { workspaceId, metricDefinitionId: row.id, key: row.key, version: row.version });
      return row;
    });
  }

  listSources(workspaceId: string, status?: AnalyticsSourceStatus) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsSource).find({ where: { workspaceId, deletedAt: IsNull(), ...(status ? { status } : {}) } as any, order: { createdAt: 'DESC' } }),
    );
  }

  createSource(workspaceId: string, dto: CreateAnalyticsSourceDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      try {
        const row = await m.getRepository(AnalyticsSource).save({
          workspaceId, key: dto.key, name: dto.name, kind: dto.kind,
          status: dto.status ?? AnalyticsSourceStatus.DRAFT, config: dto.config ?? {},
          secretRef: dto.secretRef ?? null, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
          deletedAt: null,
        });
        await this.audit(m, workspaceId, actorId, 'analytics.source_created', 'analytics_source', row.id, { key: row.key, kind: row.kind });
        await this.emit(m, workspaceId, 'analytics.source_created', 'analytics_source', row.id, { workspaceId, sourceId: row.id, key: row.key, kind: row.kind });
        return row;
      } catch (error) {
        this.conflict('Analytics source', error);
      }
    });
  }

  setSourceStatus(workspaceId: string, sourceId: string, status: AnalyticsSourceStatus, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(AnalyticsSource).findOne({ where: { id: sourceId, workspaceId, deletedAt: IsNull() } as any });
      if (!row) throw new NotFoundException('Analytics source not found');
      row.status = status;
      const saved = await m.getRepository(AnalyticsSource).save(row);
      await this.audit(m, workspaceId, actorId, 'analytics.source_status_changed', 'analytics_source', saved.id, { status });
      await this.emit(m, workspaceId, 'analytics.source_status_changed', 'analytics_source', saved.id, { workspaceId, sourceId: saved.id, status });
      return saved;
    });
  }

  listConnections(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsConnection).find({ where: { workspaceId, deletedAt: IsNull() } as any, order: { createdAt: 'DESC' } }),
    );
  }

  createConnection(workspaceId: string, dto: CreateAnalyticsConnectionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const source = await m.getRepository(AnalyticsSource).findOne({ where: { id: dto.sourceId, workspaceId, deletedAt: IsNull() } as any });
      if (!source) throw new NotFoundException('Analytics source not found');
      try {
        const row = await m.getRepository(AnalyticsConnection).save({
          workspaceId, sourceId: source.id, key: dto.key,
          status: dto.status ?? AnalyticsSourceStatus.DRAFT, config: dto.config ?? {},
          secretRef: dto.secretRef ?? null, lastConnectedAt: null, metadata: dto.metadata ?? {},
          createdBy: actorId ?? null, deletedAt: null,
        });
        await this.audit(m, workspaceId, actorId, 'analytics.connection_created', 'analytics_connection', row.id, { key: row.key, sourceId: row.sourceId });
        await this.emit(m, workspaceId, 'analytics.connection_created', 'analytics_connection', row.id, { workspaceId, connectionId: row.id, sourceId: row.sourceId, key: row.key });
        return row;
      } catch (error) {
        this.conflict('Analytics connection', error);
      }
    });
  }

  listStreams(workspaceId: string, status?: AnalyticsStreamStatus) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsStream).find({ where: { workspaceId, deletedAt: IsNull(), ...(status ? { status } : {}) } as any, order: { createdAt: 'DESC' } }),
    );
  }

  createStream(workspaceId: string, dto: CreateAnalyticsStreamDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (dto.sourceId) {
        const source = await m.getRepository(AnalyticsSource).findOne({ where: { id: dto.sourceId, workspaceId, deletedAt: IsNull() } as any });
        if (!source) throw new NotFoundException('Analytics source not found');
      }
      try {
        const row = await m.getRepository(AnalyticsStream).save({
          workspaceId, sourceId: dto.sourceId ?? null, key: dto.key, name: dto.name,
          eventType: dto.eventType, status: dto.status ?? AnalyticsStreamStatus.DRAFT,
          config: dto.config ?? {}, metadata: dto.metadata ?? {}, createdBy: actorId ?? null, deletedAt: null,
        });
        await this.audit(m, workspaceId, actorId, 'analytics.stream_created', 'analytics_stream', row.id, { key: row.key, eventType: row.eventType });
        await this.emit(m, workspaceId, 'analytics.stream_created', 'analytics_stream', row.id, { workspaceId, streamId: row.id, key: row.key, eventType: row.eventType });
        return row;
      } catch (error) {
        this.conflict('Analytics stream', error);
      }
    });
  }

  setStreamStatus(workspaceId: string, streamId: string, status: AnalyticsStreamStatus, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(AnalyticsStream).findOne({ where: { id: streamId, workspaceId, deletedAt: IsNull() } as any });
      if (!row) throw new NotFoundException('Analytics stream not found');
      row.status = status;
      const saved = await m.getRepository(AnalyticsStream).save(row);
      await this.audit(m, workspaceId, actorId, 'analytics.stream_status_changed', 'analytics_stream', saved.id, { status });
      await this.emit(m, workspaceId, 'analytics.stream_status_changed', 'analytics_stream', saved.id, { workspaceId, streamId: saved.id, status });
      return saved;
    });
  }

  listSchemas(workspaceId: string, streamId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsSchema).find({ where: { workspaceId, ...(streamId ? { streamId } : {}) } as any, order: { version: 'DESC' } }),
    );
  }

  createSchema(workspaceId: string, dto: CreateAnalyticsSchemaDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const stream = await m.getRepository(AnalyticsStream).findOne({ where: { id: dto.streamId, workspaceId, deletedAt: IsNull() } as any });
      if (!stream) throw new NotFoundException('Analytics stream not found');
      try {
        const row = await m.getRepository(AnalyticsSchema).save({
          workspaceId, streamId: stream.id, version: dto.version, jsonSchema: dto.jsonSchema,
          status: dto.status ?? AnalyticsSchemaStatus.DRAFT, metadata: dto.metadata ?? {},
          activatedAt: dto.status === AnalyticsSchemaStatus.ACTIVE ? new Date() : null,
        });
        await this.audit(m, workspaceId, actorId, 'analytics.schema_created', 'analytics_schema', row.id, { streamId: row.streamId, version: row.version });
        await this.emit(m, workspaceId, 'analytics.schema_created', 'analytics_schema', row.id, { workspaceId, schemaId: row.id, streamId: row.streamId, version: row.version });
        return row;
      } catch (error) {
        this.conflict('Analytics schema', error);
      }
    });
  }

  activateSchema(workspaceId: string, schemaId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const target = await m.getRepository(AnalyticsSchema).findOne({ where: { id: schemaId, workspaceId } as any });
      if (!target) throw new NotFoundException('Analytics schema not found');
      await m.getRepository(AnalyticsSchema).update(
        { workspaceId, streamId: target.streamId, status: AnalyticsSchemaStatus.ACTIVE } as any,
        { status: AnalyticsSchemaStatus.DEPRECATED },
      );
      target.status = AnalyticsSchemaStatus.ACTIVE;
      target.activatedAt = new Date();
      const row = await m.getRepository(AnalyticsSchema).save(target);
      await this.audit(m, workspaceId, actorId, 'analytics.schema_activated', 'analytics_schema', row.id, { streamId: row.streamId, version: row.version });
      await this.emit(m, workspaceId, 'analytics.schema_activated', 'analytics_schema', row.id, { workspaceId, schemaId: row.id, streamId: row.streamId, version: row.version });
      return row;
    });
  }

  requestIngestionJob(workspaceId: string, dto: CreateAnalyticsIngestionJobDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repository = m.getRepository(AnalyticsIngestionJob);
      const existing = await repository.findOne({ where: { workspaceId, idempotencyKey: dto.idempotencyKey } as any });
      if (existing) return existing;
      if (dto.sourceId) {
        const source = await m.getRepository(AnalyticsSource).findOne({ where: { id: dto.sourceId, workspaceId, deletedAt: IsNull() } as any });
        if (!source) throw new NotFoundException('Analytics source not found');
      }
      if (dto.streamId) {
        const stream = await m.getRepository(AnalyticsStream).findOne({ where: { id: dto.streamId, workspaceId, deletedAt: IsNull() } as any });
        if (!stream) throw new NotFoundException('Analytics stream not found');
      }
      const row = await repository.save({
        workspaceId, sourceId: dto.sourceId ?? null, streamId: dto.streamId ?? null,
        idempotencyKey: dto.idempotencyKey, status: AnalyticsIngestionJobStatus.REQUESTED,
        requestedAt: new Date(), metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
        recordsReceived: 0, recordsAccepted: 0, recordsRejected: 0,
        startedAt: null, finishedAt: null, errorMessage: null,
      });
      await this.audit(m, workspaceId, actorId, 'analytics.ingestion_requested', 'analytics_ingestion_job', row.id, { idempotencyKey: row.idempotencyKey });
      await this.emit(m, workspaceId, 'analytics.ingestion_requested', 'analytics_ingestion_job', row.id, { workspaceId, jobId: row.id, idempotencyKey: row.idempotencyKey, sourceId: row.sourceId, streamId: row.streamId });
      return row;
    });
  }

  listIngestionJobs(workspaceId: string, status: AnalyticsIngestionJobStatus | undefined, pagination: ResolvedPagination) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsIngestionJob).findAndCount({
        where: { workspaceId, ...(status ? { status } : {}) } as any,
        ...findOptionsForPagination(pagination),
      }),
    );
  }

  getIngestionJob(workspaceId: string, jobId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const job = await m.getRepository(AnalyticsIngestionJob).findOne({ where: { id: jobId, workspaceId } as any });
      if (!job) throw new NotFoundException('Analytics ingestion job not found');
      const errors = await m.getRepository(AnalyticsIngestionError).find({ where: { workspaceId, jobId: job.id } as any, order: { createdAt: 'ASC' } });
      return { ...job, errors };
    });
  }

  ingestEvent(workspaceId: string, dto: IngestAnalyticsEventDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repository = m.getRepository(AnalyticsEventEnvelope);
      const existing = await repository.findOne({ where: { workspaceId, eventId: dto.eventId } as any });
      if (existing) return existing;
      const dedupeKey = dto.dedupeKey ?? dto.eventId;
      if (dto.streamId) {
        const stream = await m.getRepository(AnalyticsStream).findOne({ where: { id: dto.streamId, workspaceId, deletedAt: IsNull() } as any });
        if (!stream) throw new NotFoundException('Analytics stream not found');
        if (stream.status !== AnalyticsStreamStatus.ACTIVE) throw new BadRequestException('Analytics stream is not active');
        const duplicate = await repository.findOne({ where: { workspaceId, streamId: stream.id, dedupeKey } as any });
        if (duplicate) return duplicate;
      }
      if (dto.sourceId) {
        const source = await m.getRepository(AnalyticsSource).findOne({ where: { id: dto.sourceId, workspaceId, deletedAt: IsNull() } as any });
        if (!source) throw new NotFoundException('Analytics source not found');
      }
      if (dto.schemaId) {
        const schema = await m.getRepository(AnalyticsSchema).findOne({ where: { id: dto.schemaId, workspaceId } as any });
        if (!schema) throw new NotFoundException('Analytics schema not found');
        if (schema.status !== AnalyticsSchemaStatus.ACTIVE) throw new BadRequestException('Analytics schema is not active');
      }
      if (dto.assetId) {
        const asset = await m.getRepository(Asset).findOne({ where: { id: dto.assetId, workspaceId } as any });
        if (!asset) throw new NotFoundException('Asset not found');
      }
      this.assertNoSensitivePayload(dto.payload);
      const consentRequired = dto.consentRequired ?? true;
      if (consentRequired && !dto.consentGranted) throw new BadRequestException('Consent is required for this analytics event');
      try {
        const row = await repository.save({
          workspaceId, eventId: dto.eventId, sourceId: dto.sourceId ?? null,
          streamId: dto.streamId ?? null, schemaId: dto.schemaId ?? null,
          assetId: dto.assetId ?? null, dedupeKey,
          occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : new Date(),
          receivedAt: new Date(), consentRequired, consentGranted: dto.consentGranted ?? false,
          payload: dto.payload, normalizedPayload: dto.normalizedPayload ?? {},
          status: AnalyticsEventStatus.VALIDATED, errorMessage: null, processedAt: null,
          metadata: dto.metadata ?? {},
        });
        await this.audit(m, workspaceId, actorId, 'analytics.event_received', 'analytics_event_envelope', row.id, { eventId: row.eventId, streamId: row.streamId });
        await this.emit(m, workspaceId, 'analytics.event_received', 'analytics_event_envelope', row.id, { workspaceId, eventId: row.id, externalEventId: row.eventId, streamId: row.streamId, schemaId: row.schemaId });
        return row;
      } catch (error) {
        this.conflict('Analytics event', error);
      }
    });
  }

  listEvents(workspaceId: string, status?: AnalyticsEventStatus, streamId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsEventEnvelope).find({
        where: { workspaceId, ...(status ? { status } : {}), ...(streamId ? { streamId } : {}) } as any,
        order: { occurredAt: 'DESC' },
      }),
    );
  }

  collectEvents(workspaceId: string, dto: CollectAnalyticsEventsDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const envelopes = m.getRepository(AnalyticsEventEnvelope);
      const results: Array<{ eventId: string; status: string; id?: string }> = [];
      let accepted = 0;
      let ignored = 0;
      let deduped = 0;
      for (const event of dto.events) {
        const source = await m.getRepository(AnalyticsSource).findOne({ where: { workspaceId, key: event.sourceKey, deletedAt: IsNull() } as any });
        if (!source) {
          ignored += 1;
          results.push({ eventId: event.eventId, status: 'ignored' });
          continue;
        }
        const stream = await m.getRepository(AnalyticsStream).findOne({ where: { workspaceId, sourceId: source.id, key: event.streamKey, deletedAt: IsNull() } as any });
        if (!stream || stream.status !== AnalyticsStreamStatus.ACTIVE) {
          ignored += 1;
          results.push({ eventId: event.eventId, status: 'ignored' });
          continue;
        }
        const schema = await m.getRepository(AnalyticsSchema).findOne({ where: { workspaceId, streamId: stream.id, version: event.schemaVersion, status: AnalyticsSchemaStatus.ACTIVE } as any });
        if (!schema) {
          ignored += 1;
          results.push({ eventId: event.eventId, status: 'ignored' });
          continue;
        }
        const category = typeof stream.config?.consentCategory === 'string' ? stream.config.consentCategory : 'analytics';
        if (event.consent?.[category] !== true) {
          ignored += 1;
          results.push({ eventId: event.eventId, status: 'ignored' });
          continue;
        }
        const rateLimitValue = source.config?.rateLimitPerMinute ?? stream.config?.rateLimitPerMinute ?? 100;
        const rateLimit = typeof rateLimitValue === 'number' && Number.isFinite(rateLimitValue) ? rateLimitValue : 100;
        const windowStart = new Date(Math.floor(Date.now() / 60000) * 60000);
        const rateRows = await m.query(`
          INSERT INTO analytics_collector_rate_limits (id, workspace_id, source_id, window_start, event_count)
          VALUES (uuid_generate_v4(), $1, $2, $3, 1)
          ON CONFLICT (workspace_id, source_id, window_start)
          DO UPDATE SET event_count = analytics_collector_rate_limits.event_count + 1, updated_at = now()
          RETURNING event_count
        `, [workspaceId, source.id, windowStart]) as Array<{ event_count: string | number }>;
        if (Number(rateRows[0].event_count) > rateLimit) throw new HttpException('Analytics collector rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        const dedupeKey = event.dedupeKey ?? event.eventId;
        const existing = await envelopes.findOne({ where: { workspaceId, eventId: event.eventId } as any });
        if (existing) {
          deduped += 1;
          results.push({ eventId: event.eventId, status: 'deduped', id: existing.id });
          continue;
        }
        const duplicate = await envelopes.findOne({ where: { workspaceId, streamId: stream.id, dedupeKey } as any });
        if (duplicate) {
          deduped += 1;
          results.push({ eventId: event.eventId, status: 'deduped', id: duplicate.id });
          continue;
        }
        if (event.assetId) {
          const asset = await m.getRepository(Asset).findOne({ where: { id: event.assetId, workspaceId } as any });
          if (!asset) throw new NotFoundException('Asset not found');
        }
        const row = await envelopes.save({
          workspaceId, eventId: event.eventId, sourceId: source.id, streamId: stream.id,
          schemaId: schema.id, assetId: event.assetId ?? null, dedupeKey,
          occurredAt: event.occurredAt ? new Date(event.occurredAt) : new Date(),
          receivedAt: new Date(), consentRequired: true, consentGranted: true,
          payload: this.sanitizePayload(event.payload, stream.config?.allowedKeys),
          normalizedPayload: {}, status: AnalyticsEventStatus.VALIDATED,
          errorMessage: null, processedAt: null, metadata: { collector: true, consentCategory: category },
        });
        await this.audit(m, workspaceId, actorId, 'analytics.event_collected', 'analytics_event_envelope', row.id, { eventId: row.eventId, sourceId: source.id, streamId: stream.id });
        await this.emit(m, workspaceId, 'analytics.event_received', 'analytics_event_envelope', row.id, { workspaceId, eventId: row.id, externalEventId: row.eventId, streamId: stream.id, schemaId: schema.id });
        accepted += 1;
        results.push({ eventId: event.eventId, status: 'accepted', id: row.id });
      }
      return { accepted, ignored, deduped, results };
    });
  }

  listAggregates(workspaceId: string, query: AnalyticsAggregateQueryDto) {
    const where: Record<string, unknown> = { workspaceId };
    if (query.streamId) where.streamId = query.streamId;
    if (query.metricKey) where.metricKey = query.metricKey;
    if (query.windowStart || query.windowEnd) {
      where.bucketStart = Between(
        new Date(query.windowStart ?? '1970-01-01T00:00:00.000Z'),
        new Date(query.windowEnd ?? Date.now()),
      );
    }
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsAggregate).find({ where: where as any, order: { bucketStart: 'ASC' } }),
    );
  }
}
