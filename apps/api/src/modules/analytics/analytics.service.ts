import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, IsNull, QueryFailedError } from 'typeorm';
import {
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
import { CreateAnalyticsConnectionDto } from './dto/create-analytics-connection.dto';
import { CreateAnalyticsIngestionJobDto } from './dto/create-analytics-ingestion-job.dto';
import { CreateAnalyticsMetricDefinitionDto } from './dto/create-analytics-metric-definition.dto';
import { CreateAnalyticsSchemaDto } from './dto/create-analytics-schema.dto';
import { CreateAnalyticsSourceDto } from './dto/create-analytics-source.dto';
import { CreateAnalyticsStreamDto } from './dto/create-analytics-stream.dto';
import { IngestAnalyticsEventDto } from './dto/ingest-analytics-event.dto';

const SENSITIVE_KEYS = new Set([
  'password', 'secret', 'token', 'authorization', 'apikey', 'api_key', 'accesskey', 'access_key',
  'ssn', 'email', 'phone', 'dateofbirth', 'date_of_birth', 'creditcard', 'credit_card', 'cardnumber', 'card_number',
]);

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

  listIngestionJobs(workspaceId: string, status?: AnalyticsIngestionJobStatus) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) =>
      m.getRepository(AnalyticsIngestionJob).find({ where: { workspaceId, ...(status ? { status } : {}) } as any, order: { requestedAt: 'DESC' } }),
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
}
