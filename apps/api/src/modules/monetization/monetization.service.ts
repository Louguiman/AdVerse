import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { DataSource, IsNull } from 'typeorm';
import { Asset, AuditLog, MonetizationAssessment, MonetizationAssessmentStatus, MonetizationChannel, MonetizationChannelConfiguration, MonetizationChannelKind, MonetizationChannelStatus, MonetizationEvent, MonetizationEventStatus, MonetizationProfile, MonetizationProviderAccount, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { CreateMonetizationChannelDto } from './dto/create-monetization-channel.dto';
import { CreateMonetizationProfileDto } from './dto/create-monetization-profile.dto';
import { CreateProviderAccountDto } from './dto/create-provider-account.dto';
import { IngestMonetizationEventDto } from './dto/ingest-monetization-event.dto';
import { IngestMonetizationWebhookDto } from './dto/ingest-monetization-webhook.dto';

@Injectable()
export class MonetizationService {
  constructor(private readonly dataSource: DataSource) {}

  private async requireAsset(manager: any, workspaceId: string, assetId?: string) {
    if (!assetId) return null;
    const asset = await manager.getRepository(Asset).findOne({ where: { id: assetId, workspaceId } as any });
    if (!asset) throw new NotFoundException('Asset not found');
    return asset;
  }

  listProfiles(workspaceId: string, assetId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(MonetizationProfile).find({ where: { workspaceId, deletedAt: IsNull(), ...(assetId ? { assetId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createProfile(workspaceId: string, dto: CreateMonetizationProfileDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, dto.assetId);
      const row = await m.getRepository(MonetizationProfile).save({
        workspaceId, assetId: dto.assetId ?? null, key: dto.key, name: dto.name,
        status: dto.status ?? MonetizationChannelStatus.DRAFT, scoringVersion: dto.scoringVersion ?? 'v1',
        config: dto.config ?? {}, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.profile_created', resourceType: 'monetization_profile', resourceId: row.id, metadata: { key: row.key, assetId: row.assetId } as any });
      return row;
    });
  }

  listChannels(workspaceId: string, assetId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(MonetizationChannel).find({ where: { workspaceId, deletedAt: IsNull(), ...(assetId ? { assetId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createChannel(workspaceId: string, dto: CreateMonetizationChannelDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, dto.assetId);
      const row = await m.getRepository(MonetizationChannel).save({
        workspaceId, assetId: dto.assetId ?? null, key: dto.key, name: dto.name, kind: dto.kind,
        status: dto.status ?? MonetizationChannelStatus.DRAFT, providerKey: dto.providerKey ?? null,
        config: dto.config ?? {}, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(MonetizationChannelConfiguration).save({ workspaceId, channelId: row.id, version: 1, status: row.status, config: row.config, metadata: { initial: true }, createdBy: actorId ?? null });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.channel_created', resourceType: 'monetization_channel', resourceId: row.id, metadata: { kind: row.kind, assetId: row.assetId, providerKey: row.providerKey } as any });
      return row;
    });
  }

  async updateChannelStatus(workspaceId: string, channelId: string, dto: { status: MonetizationChannelStatus; approvedAssessmentId?: string; reason?: string }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(MonetizationChannel);
      const row = await repo.findOne({ where: { id: channelId, workspaceId, deletedAt: IsNull() } as any });
      if (!row) throw new NotFoundException('Monetization channel not found');
      if (dto.status === row.status) return row;
      if (dto.status === MonetizationChannelStatus.ACTIVE) {
        if (!dto.approvedAssessmentId) throw new BadRequestException('approvedAssessmentId is required to activate a channel');
        const assessment = await m.getRepository(MonetizationAssessment).findOne({ where: { id: dto.approvedAssessmentId, workspaceId } as any });
        if (!assessment) throw new NotFoundException('Monetization assessment not found');
        if (assessment.status !== MonetizationAssessmentStatus.APPROVED) throw new BadRequestException('Assessment must be approved before channel activation');
        if ((assessment.assetId ?? null) !== (row.assetId ?? null)) throw new BadRequestException('Assessment asset scope must match channel asset scope');
      }
      const from = row.status;
      row.status = dto.status;
      row.metadata = { ...(row.metadata ?? {}), lastStatusChange: { from, to: dto.status, by: actorId ?? null, reason: dto.reason ?? null, approvedAssessmentId: dto.approvedAssessmentId ?? null, at: new Date().toISOString() } };
      const saved = await repo.save(row);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.channel_status_changed', resourceType: 'monetization_channel', resourceId: row.id, metadata: { from, to: dto.status, approvedAssessmentId: dto.approvedAssessmentId ?? null } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.channel_status_changed', aggregateType: 'monetization_channel', aggregateId: row.id, payload: { workspaceId, channelId: row.id, from, to: dto.status, approvedAssessmentId: dto.approvedAssessmentId ?? null } } as any);
      return saved;
    });
  }

  listProviderAccounts(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(MonetizationProviderAccount).find({ where: { workspaceId, deletedAt: IsNull() } as any, order: { createdAt: 'DESC' } }));
  }

  listChannelConfigurations(workspaceId: string, channelId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      const channel = await m.getRepository(MonetizationChannel).findOne({ where: { id: channelId, workspaceId, deletedAt: IsNull() } as any });
      if (!channel) throw new NotFoundException('Monetization channel not found');
      return m.getRepository(MonetizationChannelConfiguration).find({ where: { workspaceId, channelId } as any, order: { version: 'DESC', createdAt: 'DESC' } });
    });
  }

  createChannelConfiguration(workspaceId: string, channelId: string, dto: { providerAccountId?: string; status?: MonetizationChannelStatus; config?: Record<string, unknown>; metadata?: Record<string, unknown> }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const channel = await m.getRepository(MonetizationChannel).findOne({ where: { id: channelId, workspaceId, deletedAt: IsNull() } as any });
      if (!channel) throw new NotFoundException('Monetization channel not found');
      if (dto.providerAccountId) {
        const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: dto.providerAccountId, workspaceId, deletedAt: IsNull() } as any });
        if (!account) throw new NotFoundException('Provider account not found');
      }
      const latest = await m.getRepository(MonetizationChannelConfiguration).findOne({ where: { workspaceId, channelId } as any, order: { version: 'DESC' } });
      const version = (latest?.version ?? 0) + 1;
      const row = await m.getRepository(MonetizationChannelConfiguration).save({
        workspaceId,
        channelId,
        providerAccountId: dto.providerAccountId ?? latest?.providerAccountId ?? null,
        version,
        status: dto.status ?? MonetizationChannelStatus.DRAFT,
        config: dto.config ?? latest?.config ?? {},
        metadata: { ...(dto.metadata ?? {}), recommendationOnly: false },
        createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.channel_config_versioned', resourceType: 'monetization_channel', resourceId: channelId, metadata: { configurationId: row.id, version } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.channel_config_versioned', aggregateType: 'monetization_channel', aggregateId: channelId, payload: { workspaceId, channelId, configurationId: row.id, version } } as any);
      return row;
    });
  }

  createProviderAccount(workspaceId: string, dto: CreateProviderAccountDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(MonetizationProviderAccount).save({
        workspaceId, providerKey: dto.providerKey, name: dto.name, status: dto.status ?? undefined,
        secretRef: dto.secretRef ?? null, config: dto.config ?? {}, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.provider_account_created', resourceType: 'monetization_provider_account', resourceId: row.id, metadata: { providerKey: row.providerKey, hasSecretRef: !!row.secretRef } as any });
      return row;
    });
  }


  listEvents(workspaceId: string, assetId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      const qb = m.getRepository(MonetizationEvent).createQueryBuilder('e').where('e.workspace_id = :workspaceId', { workspaceId }).orderBy('e.received_at', 'DESC').limit(200);
      if (assetId) qb.andWhere(`(e.normalized_payload ->> 'assetId') = :assetId`, { assetId });
      return qb.getMany();
    });
  }


  async ingestWebhook(workspaceId: string, providerKey: string, dto: IngestMonetizationWebhookDto, signature: string | undefined, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (!dto.providerAccountId) throw new BadRequestException('providerAccountId is required for webhook ingestion');
      const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: dto.providerAccountId, workspaceId, deletedAt: IsNull() } as any });
      if (!account) throw new NotFoundException('Provider account not found');
      if (account.providerKey !== providerKey) throw new BadRequestException('providerAccountId does not match providerKey');
      const signatureValid = this.verifyWebhookSignature(account.secretRef, dto, signature);
      if (signatureValid === false) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.webhook_signature_invalid', resourceType: 'monetization_provider_account', resourceId: account.id, metadata: { providerKey, providerEventId: dto.providerEventId } as any });
        throw new BadRequestException('Invalid webhook signature');
      }
      return this.ingestEventWithManager(m, workspaceId, {
        providerKey,
        providerEventId: dto.providerEventId,
        eventType: dto.eventType,
        providerAccountId: dto.providerAccountId,
        signatureValid: signatureValid ?? undefined,
        receivedAt: dto.receivedAt,
        payload: dto.payload,
      }, actorId);
    });
  }

  private verifyWebhookSignature(secretRef: string | null, dto: IngestMonetizationWebhookDto, signature: string | undefined): boolean | null {
    if (!secretRef) return null;
    if (!secretRef.startsWith('env:')) return null;
    const envName = secretRef.slice(4);
    const secret = process.env[envName];
    if (!secret) throw new BadRequestException(`Webhook secret env var is not configured: ${envName}`);
    if (!signature) return false;
    const body = JSON.stringify({ providerEventId: dto.providerEventId, eventType: dto.eventType, payload: dto.payload });
    const expected = createHmac('sha256', secret).update(body).digest('hex');
    const a = Buffer.from(expected, 'hex');
    const b = Buffer.from(signature.replace(/^sha256=/, ''), 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  async ingestEvent(workspaceId: string, dto: IngestMonetizationEventDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, (m) => this.ingestEventWithManager(m, workspaceId, dto, actorId));
  }

  private async ingestEventWithManager(m: any, workspaceId: string, dto: IngestMonetizationEventDto, actorId?: string) {
      let providerAccountId: string | null = dto.providerAccountId ?? null;
      if (providerAccountId) {
        const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: providerAccountId, workspaceId, deletedAt: IsNull() } as any });
        if (!account) throw new NotFoundException('Provider account not found');
        if (account.providerKey !== dto.providerKey) throw new BadRequestException('providerAccountId does not match providerKey');
      }
      const assetId = typeof dto.payload?.assetId === 'string' ? dto.payload.assetId : undefined;
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      const repo = m.getRepository(MonetizationEvent);
      const existing = await repo.findOne({ where: { workspaceId, providerKey: dto.providerKey, providerEventId: dto.providerEventId } as any });
      if (existing) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.event_deduped', resourceType: 'monetization_event', resourceId: existing.id, metadata: { providerKey: dto.providerKey, providerEventId: dto.providerEventId } as any });
        return { deduped: true, event: existing };
      }
      const normalized = this.normalizeEvent(dto);
      const status = normalized.error ? MonetizationEventStatus.FAILED : MonetizationEventStatus.NORMALIZED;
      const row = await repo.save({
        workspaceId,
        providerKey: dto.providerKey,
        providerAccountId,
        providerEventId: dto.providerEventId,
        eventType: dto.eventType,
        status,
        signatureValid: dto.signatureValid ?? null,
        rawPayload: dto.payload ?? {},
        normalizedPayload: normalized.payload,
        errorMessage: normalized.error ?? null,
        receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : new Date(),
        processedAt: new Date(),
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.event_ingested', resourceType: 'monetization_event', resourceId: row.id, metadata: { providerKey: row.providerKey, eventType: row.eventType, status: row.status, deduped: false } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.event_ingested', aggregateType: 'monetization_event', aggregateId: row.id, payload: { workspaceId, eventId: row.id, providerKey: row.providerKey, providerEventId: row.providerEventId, eventType: row.eventType, status: row.status } } as any);
      return { deduped: false, event: row };
  }

  private normalizeEvent(dto: IngestMonetizationEventDto): { payload: Record<string, unknown>; error?: string } {
    const payload = dto.payload ?? {};
    const amountRaw = payload.amount ?? payload.value ?? payload.revenue ?? null;
    let amount: string | null = null;
    if (amountRaw != null) {
      if (typeof amountRaw === 'number') {
        if (!Number.isFinite(amountRaw)) return { payload: { providerKey: dto.providerKey, eventType: dto.eventType }, error: 'Invalid amount/value in payload' };
        amount = String(amountRaw);
      } else if (typeof amountRaw === 'string' && /^-?\d+(\.\d+)?$/.test(amountRaw.trim())) {
        amount = amountRaw.trim();
      } else {
        return { payload: { providerKey: dto.providerKey, eventType: dto.eventType }, error: 'Invalid amount/value in payload' };
      }
    }
    return {
      payload: {
        providerKey: dto.providerKey,
        eventType: dto.eventType,
        providerAccountId: dto.providerAccountId ?? null,
        assetId: typeof payload.assetId === 'string' ? payload.assetId : null,
        channelId: typeof payload.channelId === 'string' ? payload.channelId : null,
        externalRef: typeof payload.externalRef === 'string' ? payload.externalRef : typeof payload.id === 'string' ? payload.id : null,
        amount,
        currency: typeof payload.currency === 'string' ? payload.currency.toUpperCase() : null,
        occurredAt: typeof payload.occurredAt === 'string' ? payload.occurredAt : null,
        source: 'provider_webhook',
      },
    };
  }
  listAssessments(workspaceId: string, assetId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(MonetizationAssessment).find({ where: { workspaceId, ...(assetId ? { assetId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createAssessment(workspaceId: string, dto: CreateAssessmentDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const asset = await this.requireAsset(m, workspaceId, dto.assetId);
      if (dto.profileId) {
        const profile = await m.getRepository(MonetizationProfile).findOne({ where: { id: dto.profileId, workspaceId, deletedAt: IsNull() } as any });
        if (!profile) throw new NotFoundException('Monetization profile not found');
      }
      const recommendation = dto.recommendation ?? this.defaultRecommendation(asset, dto);
      const score = dto.score == null ? null : dto.score.toFixed(4);
      const row = await m.getRepository(MonetizationAssessment).save({
        workspaceId, assetId: dto.assetId ?? null, profileId: dto.profileId ?? null,
        status: dto.status ?? MonetizationAssessmentStatus.DRAFT, scoringVersion: dto.scoringVersion ?? 'v1',
        score, recommendation, rationale: dto.rationale ?? {}, metadata: { ...(dto.metadata ?? {}), recommendationOnly: true }, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.assessment_created', resourceType: 'monetization_assessment', resourceId: row.id, metadata: { assetId: row.assetId, status: row.status, score: row.score } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.assessment_created', aggregateType: 'monetization_assessment', aggregateId: row.id, payload: { workspaceId, assessmentId: row.id, assetId: row.assetId, status: row.status } } as any);
      return row;
    });
  }

  async reviewAssessment(workspaceId: string, assessmentId: string, dto: { status: MonetizationAssessmentStatus; note?: string; metadata?: Record<string, unknown> }, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(MonetizationAssessment);
      const row = await repo.findOne({ where: { id: assessmentId, workspaceId } as any });
      if (!row) throw new NotFoundException('Monetization assessment not found');
      const allowed: Record<string, MonetizationAssessmentStatus[]> = {
        [MonetizationAssessmentStatus.DRAFT]: [MonetizationAssessmentStatus.RECOMMENDED, MonetizationAssessmentStatus.REJECTED],
        [MonetizationAssessmentStatus.RECOMMENDED]: [MonetizationAssessmentStatus.APPROVED, MonetizationAssessmentStatus.REJECTED, MonetizationAssessmentStatus.DRAFT],
        [MonetizationAssessmentStatus.APPROVED]: [MonetizationAssessmentStatus.REJECTED],
        [MonetizationAssessmentStatus.REJECTED]: [MonetizationAssessmentStatus.DRAFT],
      };
      if (dto.status === row.status) return row;
      if (!(allowed[row.status] ?? []).includes(dto.status)) throw new BadRequestException(`Invalid assessment transition: ${row.status} -> ${dto.status}`);
      const from = row.status;
      row.status = dto.status;
      row.metadata = { ...(row.metadata ?? {}), review: { by: actorId ?? null, at: new Date().toISOString(), note: dto.note ?? null, ...(dto.metadata ?? {}) }, recommendationOnly: true, activationApproved: dto.status === MonetizationAssessmentStatus.APPROVED };
      const saved = await repo.save(row);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.assessment_reviewed', resourceType: 'monetization_assessment', resourceId: row.id, metadata: { from, to: dto.status } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.assessment_reviewed', aggregateType: 'monetization_assessment', aggregateId: row.id, payload: { workspaceId, assessmentId: row.id, from, to: dto.status } } as any);
      return saved;
    });
  }

  private defaultRecommendation(asset: Asset | null, dto: CreateAssessmentDto): Record<string, unknown> {
    const suggested = [MonetizationChannelKind.ADS, MonetizationChannelKind.AFFILIATE];
    if ((asset as any)?.type === 'directory' || (asset as any)?.type === 'marketplace') suggested.push(MonetizationChannelKind.LEADGEN);
    return {
      suggestedChannels: suggested,
      activation: 'manual_approval_required',
      note: 'Recommendation only; no channel activation performed.',
      requestedScore: dto.score ?? null,
    };
  }
}
