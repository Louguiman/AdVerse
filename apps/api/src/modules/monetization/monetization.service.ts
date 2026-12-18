import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { Asset, AuditLog, MonetizationAssessment, MonetizationAssessmentStatus, MonetizationAttribution, MonetizationAttributionStatus, MonetizationChannel, MonetizationChannelConfiguration, MonetizationChannelKind, MonetizationChannelStatus, MonetizationEvent, MonetizationEventStatus, MonetizationPlacement, MonetizationPlacementPolicyStatus, MonetizationPolicyDecision, MonetizationPolicyDecisionStatus, MonetizationProfile, MonetizationProviderAccount, MonetizationSyncRun, MonetizationSyncRunStatus, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { CreateMonetizationChannelDto } from './dto/create-monetization-channel.dto';
import { CreateMonetizationProfileDto } from './dto/create-monetization-profile.dto';
import { CreateProviderAccountDto } from './dto/create-provider-account.dto';
import { IngestMonetizationEventDto } from './dto/ingest-monetization-event.dto';
import { IngestMonetizationWebhookDto } from './dto/ingest-monetization-webhook.dto';
import { CreateMonetizationPlacementDto } from './dto/create-monetization-placement.dto';
import { UpdateMonetizationPlacementDto } from './dto/update-monetization-placement.dto';
import { RequestMonetizationSyncDto } from './dto/request-monetization-sync.dto';
import { RecordMonetizationPolicyDecisionDto } from './dto/record-monetization-policy-decision.dto';
import { EvaluateAdPlacementDto } from './dto/evaluate-ad-placement.dto';
import { ListMonetizationAttributionsDto } from './dto/list-monetization-attributions.dto';
import { ReconciliationWindowDto } from './dto/reconciliation-window.dto';
import { getMonetizationProvider } from './providers/provider';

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

  listProviderSyncRuns(workspaceId: string, providerAccountId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(MonetizationSyncRun).find({ where: { workspaceId, ...(providerAccountId ? { providerAccountId } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  requestProviderSync(workspaceId: string, providerAccountId: string, dto: RequestMonetizationSyncDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: providerAccountId, workspaceId, deletedAt: IsNull() } as any });
      if (!account) throw new NotFoundException('Provider account not found');
      const now = new Date();
      const windowStart = dto.windowStart ? new Date(dto.windowStart) : new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const windowEnd = dto.windowEnd ? new Date(dto.windowEnd) : now;
      if (!Number.isFinite(windowStart.getTime()) || !Number.isFinite(windowEnd.getTime()) || windowStart >= windowEnd) throw new BadRequestException('Invalid sync window');
      if (windowEnd.getTime() - windowStart.getTime() > 31 * 24 * 60 * 60 * 1000) throw new BadRequestException('Sync window cannot exceed 31 days');
      const idempotencyKey = `${providerAccountId}:${windowStart.toISOString()}:${windowEnd.toISOString()}`;
      const runRepo = m.getRepository(MonetizationSyncRun);
      const existing = await runRepo.findOne({ where: { workspaceId, idempotencyKey } as any });
      if (existing) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.sync_request_deduped', resourceType: 'monetization_sync_run', resourceId: existing.id, metadata: { providerAccountId, idempotencyKey } as any });
        return { deduped: true, syncRun: existing, eventId: existing.requestedEventId };
      }
      const run = await runRepo.save({
        workspaceId, providerAccountId, providerKey: account.providerKey, idempotencyKey,
        windowStart, windowEnd, status: MonetizationSyncRunStatus.REQUESTED,
        lastCursorAt: null, eventsReceived: 0, eventsIngested: 0, eventsDeduped: 0,
        errorMessage: null, requestedBy: actorId ?? null, requestedEventId: null,
        startedAt: null, finishedAt: null, metadata: {},
      } as any);
      const outbox = await m.getRepository(OutboxEvent).save({
        workspaceId, eventType: 'monetization.sync_requested', aggregateType: 'monetization_sync_run', aggregateId: run.id,
        payload: { workspaceId, syncRunId: run.id, providerAccountId, providerKey: account.providerKey, windowStart: windowStart.toISOString(), windowEnd: windowEnd.toISOString() },
      } as any);
      run.requestedEventId = outbox.id;
      const saved = await runRepo.save(run);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.sync_requested', resourceType: 'monetization_sync_run', resourceId: saved.id, metadata: { providerAccountId, providerKey: account.providerKey, windowStart: windowStart.toISOString(), windowEnd: windowEnd.toISOString() } as any });
      return { deduped: false, syncRun: saved, eventId: outbox.id };
    });
  }

  listPlacements(workspaceId: string, assetId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      return m.getRepository(MonetizationPlacement).find({ where: { workspaceId, deletedAt: IsNull(), ...(assetId ? { assetId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createPlacement(workspaceId: string, dto: CreateMonetizationPlacementDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requireAsset(m, workspaceId, dto.assetId);
      const channel = await m.getRepository(MonetizationChannel).findOne({ where: { id: dto.channelId, workspaceId, deletedAt: IsNull() } as any });
      if (!channel) throw new NotFoundException('Monetization channel not found');
      if (channel.assetId && channel.assetId !== dto.assetId) throw new BadRequestException('Channel asset scope must match placement asset');
      const row = await m.getRepository(MonetizationPlacement).save({
        workspaceId, assetId: dto.assetId, channelId: dto.channelId, key: dto.key,
        providerKey: dto.providerKey ?? channel.providerKey ?? null,
        slot: dto.slot, format: dto.format ?? 'banner', position: dto.position ?? 'inline',
        reportingUnit: dto.reportingUnit ?? dto.key,
        status: dto.status ?? MonetizationChannelStatus.DRAFT,
        requiresConsent: dto.requiresConsent ?? true,
        policyStatus: dto.policyStatus ?? MonetizationPlacementPolicyStatus.UNKNOWN,
        metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.placement_created', resourceType: 'monetization_placement', resourceId: row.id, metadata: { assetId: row.assetId, channelId: row.channelId, slot: row.slot, position: row.position, reportingUnit: row.reportingUnit } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.placement_created', aggregateType: 'monetization_placement', aggregateId: row.id, payload: { workspaceId, placementId: row.id, assetId: row.assetId, status: row.status } } as any);
      return row;
    });
  }

  updatePlacement(workspaceId: string, placementId: string, dto: UpdateMonetizationPlacementDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(MonetizationPlacement);
      const row = await repo.findOne({ where: { id: placementId, workspaceId, deletedAt: IsNull() } as any });
      if (!row) throw new NotFoundException('Monetization placement not found');
      if (dto.slot !== undefined) row.slot = dto.slot;
      if (dto.format !== undefined) row.format = dto.format;
      if (dto.position !== undefined) row.position = dto.position;
      if (dto.reportingUnit !== undefined) row.reportingUnit = dto.reportingUnit;
      if (dto.status !== undefined) row.status = dto.status;
      if (dto.requiresConsent !== undefined) row.requiresConsent = dto.requiresConsent;
      if (dto.policyStatus !== undefined) row.policyStatus = dto.policyStatus;
      if (dto.metadata !== undefined) row.metadata = { ...(row.metadata ?? {}), ...dto.metadata };
      const saved = await repo.save(row);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.placement_updated', resourceType: 'monetization_placement', resourceId: row.id, metadata: { status: row.status, policyStatus: row.policyStatus, reportingUnit: row.reportingUnit } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.placement_updated', aggregateType: 'monetization_placement', aggregateId: row.id, payload: { workspaceId, placementId: row.id, status: row.status, policyStatus: row.policyStatus } } as any);
      return saved;
    });
  }

  async evaluateAdsEligibility(workspaceId: string, placementId: string, dto: EvaluateAdPlacementDto, actorId?: string) {
    const result = await withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const placement = await m.getRepository(MonetizationPlacement).findOne({ where: { id: placementId, workspaceId, deletedAt: IsNull() } as any });
      if (!placement) throw new NotFoundException('Monetization placement not found');
      const channel = await m.getRepository(MonetizationChannel).findOne({ where: { id: placement.channelId, workspaceId, deletedAt: IsNull() } as any });
      if (!channel) throw new NotFoundException('Monetization channel not found');
      const domainRows = await m.query(`SELECT 1 FROM domains WHERE workspace_id=$1 AND asset_id=$2 AND verification_status='verified' LIMIT 1`, [workspaceId, placement.assetId]);
      const publicationRows = await m.query(`SELECT 1 FROM asset_publications WHERE workspace_id=$1 AND asset_id=$2 AND is_active=true LIMIT 1`, [workspaceId, placement.assetId]);
      const checks = [
        { key: 'provider', passed: placement.providerKey === 'adsense' || channel.providerKey === 'adsense', detail: 'Adsense provider key required' },
        { key: 'active_channel', passed: channel.status === MonetizationChannelStatus.ACTIVE && channel.kind === MonetizationChannelKind.ADS, detail: 'Channel must be active and ads-kind' },
        { key: 'active_placement', passed: placement.status === MonetizationChannelStatus.ACTIVE, detail: 'Placement must be active' },
        { key: 'verified_domain', passed: domainRows.length > 0, detail: 'Asset must have a verified domain' },
        { key: 'published_asset', passed: publicationRows.length > 0, detail: 'Asset must have an active publication' },
        { key: 'consent_managed', passed: placement.requiresConsent === true, detail: 'Consent gate must be enabled' },
        { key: 'reporting_unit', passed: typeof placement.reportingUnit === 'string' && placement.reportingUnit.length > 0, detail: 'Reporting unit must be set' },
        { key: 'policy', passed: placement.policyStatus !== MonetizationPlacementPolicyStatus.BLOCKED && placement.policyStatus !== MonetizationPlacementPolicyStatus.REVIEW, detail: 'Placement policy must not be blocked or in review' },
      ];
      const eligible = checks.every((check) => check.passed);
      const status = eligible ? MonetizationPolicyDecisionStatus.ELIGIBLE : placement.policyStatus === MonetizationPlacementPolicyStatus.BLOCKED ? MonetizationPolicyDecisionStatus.BLOCKED : MonetizationPolicyDecisionStatus.REVIEW;
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.adsense_eligibility_evaluated', resourceType: 'monetization_placement', resourceId: placement.id, metadata: { eligible, status, checks } as any });
      return { placementId: placement.id, eligible, status, checks };
    });
    if (!dto.recordDecision) return result;
    const failed = result.checks.filter((check) => !check.passed).map((check) => check.key);
    const recorded = await this.recordPolicyDecision(workspaceId, {
      subjectType: 'placement',
      subjectId: placementId,
      policyKey: 'adsense-eligibility',
      status: result.status,
      reason: failed.length > 0 ? `Failed checks: ${failed.join(', ')}` : 'All AdSense eligibility checks passed',
      evidence: { provider: 'adsense', checks: result.checks },
      evaluatedAt: new Date().toISOString(),
    }, actorId);
    return { ...result, decision: recorded.decision, eventId: recorded.eventId };
  }

  private async requirePolicySubject(manager: any, workspaceId: string, subjectType: string, subjectId: string) {
    if (subjectType === 'placement') {
      const subject = await manager.getRepository(MonetizationPlacement).findOne({ where: { id: subjectId, workspaceId, deletedAt: IsNull() } as any });
      if (!subject) throw new NotFoundException('Monetization placement not found');
      return subject;
    }
    if (subjectType === 'channel') {
      const subject = await manager.getRepository(MonetizationChannel).findOne({ where: { id: subjectId, workspaceId, deletedAt: IsNull() } as any });
      if (!subject) throw new NotFoundException('Monetization channel not found');
      return subject;
    }
    if (subjectType === 'provider_account') {
      const subject = await manager.getRepository(MonetizationProviderAccount).findOne({ where: { id: subjectId, workspaceId, deletedAt: IsNull() } as any });
      if (!subject) throw new NotFoundException('Provider account not found');
      return subject;
    }
    const subject = await this.requireAsset(manager, workspaceId, subjectId);
    if (!subject) throw new NotFoundException('Asset not found');
    return subject;
  }

  listPolicyDecisions(workspaceId: string, subjectType?: string, subjectId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(MonetizationPolicyDecision).find({ where: { workspaceId, ...(subjectType ? { subjectType } : {}), ...(subjectId ? { subjectId } : {}) } as any, order: { evaluatedAt: 'DESC' } }));
  }

  recordPolicyDecision(workspaceId: string, dto: RecordMonetizationPolicyDecisionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await this.requirePolicySubject(m, workspaceId, dto.subjectType, dto.subjectId);
      const evaluatedAt = dto.evaluatedAt ? new Date(dto.evaluatedAt) : new Date();
      const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
      if (!Number.isFinite(evaluatedAt.getTime()) || (expiresAt && !Number.isFinite(expiresAt.getTime()))) throw new BadRequestException('Invalid policy decision dates');
      const repo = m.getRepository(MonetizationPolicyDecision);
      const existing = await repo.findOne({ where: { workspaceId, subjectType: dto.subjectType, subjectId: dto.subjectId, policyKey: dto.policyKey } as any });
      if (existing && existing.evaluatedAt >= evaluatedAt) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.policy_decision_deduped', resourceType: 'monetization_policy_decision', resourceId: existing.id, metadata: { subjectType: dto.subjectType, subjectId: dto.subjectId, policyKey: dto.policyKey } as any });
        return { deduped: true, decision: existing, eventId: existing.recordedEventId };
      }
      const saved = await repo.save(existing ? {
        ...existing,
        status: dto.status ?? MonetizationPolicyDecisionStatus.UNKNOWN,
        reason: dto.reason ?? null,
        evidence: dto.evidence ?? {},
        version: existing.version + 1,
        evaluatedAt,
        expiresAt,
        decidedBy: actorId ?? null,
        appliedAt: null,
        recordedEventId: null,
      } as any : {
        workspaceId,
        subjectType: dto.subjectType,
        subjectId: dto.subjectId,
        policyKey: dto.policyKey,
        status: dto.status ?? MonetizationPolicyDecisionStatus.UNKNOWN,
        reason: dto.reason ?? null,
        evidence: dto.evidence ?? {},
        version: 1,
        evaluatedAt,
        expiresAt,
        decidedBy: actorId ?? null,
        recordedEventId: null,
        appliedAt: null,
      } as any);
      const outbox = await m.getRepository(OutboxEvent).save({
        workspaceId, eventType: 'monetization.policy_decision_recorded', aggregateType: 'monetization_policy_decision', aggregateId: saved.id,
        payload: { workspaceId, decisionId: saved.id, subjectType: saved.subjectType, subjectId: saved.subjectId, policyKey: saved.policyKey, status: saved.status, version: saved.version },
      } as any);
      saved.recordedEventId = outbox.id;
      const final = await repo.save(saved);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: existing ? 'monetization.policy_decision_updated' : 'monetization.policy_decision_recorded', resourceType: 'monetization_policy_decision', resourceId: final.id, metadata: { subjectType: final.subjectType, subjectId: final.subjectId, policyKey: final.policyKey, status: final.status, version: final.version } as any });
      return { deduped: false, decision: final, eventId: outbox.id };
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

  listAttributions(workspaceId: string, dto: ListMonetizationAttributionsDto) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (dto.assetId) await this.requireAsset(m, workspaceId, dto.assetId);
      return m.getRepository(MonetizationAttribution).find({
        where: { workspaceId, ...(dto.eventId ? { eventId: dto.eventId } : {}), ...(dto.assetId ? { assetId: dto.assetId } : {}), ...(dto.status ? { status: dto.status } : {}) } as any,
        order: { createdAt: 'DESC' },
        take: 200,
      });
    });
  }

  requestAttribution(workspaceId: string, eventId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const event = await m.getRepository(MonetizationEvent).findOne({ where: { id: eventId, workspaceId } as any });
      if (!event) throw new NotFoundException('Monetization event not found');
      const outboxRepo = m.getRepository(OutboxEvent);
      const existing = await outboxRepo.findOne({ where: { workspaceId, eventType: 'monetization.attribution_requested', aggregateId: event.id } as any, order: { createdAt: 'DESC' } });
      if (existing) return { deduped: true, eventId: existing.id, event };
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.attribution_requested', resourceType: 'monetization_event', resourceId: event.id, metadata: { providerKey: event.providerKey, status: event.status } as any });
      const outbox = await outboxRepo.insert({ workspaceId, eventType: 'monetization.attribution_requested', aggregateType: 'monetization_event', aggregateId: event.id, payload: { workspaceId, eventId: event.id, providerKey: event.providerKey } } as any);
      return { deduped: false, eventId: outbox.identifiers[0]?.id as string | undefined, event };
    });
  }

  requestPosting(workspaceId: string, attributionId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const attribution = await m.getRepository(MonetizationAttribution).findOne({ where: { id: attributionId, workspaceId } as any });
      if (!attribution) throw new NotFoundException('Monetization attribution not found');
      if (attribution.status === MonetizationAttributionStatus.POSTED || attribution.postedAt) return { deduped: true, eventId: null, attribution };
      const outboxRepo = m.getRepository(OutboxEvent);
      const existing = await outboxRepo.findOne({ where: { workspaceId, eventType: 'monetization.posting_requested', aggregateId: attribution.id } as any, order: { createdAt: 'DESC' } });
      if (existing) return { deduped: true, eventId: existing.id, attribution };
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.posting_requested', resourceType: 'monetization_attribution', resourceId: attribution.id, metadata: { status: attribution.status, currency: attribution.currency } as any });
      const outbox = await outboxRepo.insert({ workspaceId, eventType: 'monetization.posting_requested', aggregateType: 'monetization_attribution', aggregateId: attribution.id, payload: { workspaceId, attributionId: attribution.id, eventId: attribution.eventId } } as any);
      return { deduped: false, eventId: outbox.identifiers[0]?.id as string | undefined, attribution };
    });
  }

  reconciliationReport(workspaceId: string, dto: ReconciliationWindowDto) {
    const { assetId, windowStart, windowEnd } = this.normalizeReconciliationWindow(dto);
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      const params: unknown[] = [workspaceId, windowStart, windowEnd];
      const assetEventClause = assetId ? ` AND (e.normalized_payload ->> 'assetId') = $4` : '';
      const assetAttributionClause = assetId ? ` AND a.asset_id = $4` : '';
      if (assetId) params.push(assetId);
      const syncParams = params.slice(0, 3);
      const eventRows = await m.query(`SELECT e.status::text AS status, count(*)::int AS count FROM monetization_events e WHERE e.workspace_id = $1 AND e.received_at >= $2 AND e.received_at <= $3${assetEventClause} GROUP BY e.status`, params);
      const eventRevenueRows = await m.query(`SELECT COALESCE(e.normalized_payload ->> 'currency', 'XXX') AS currency, SUM((e.normalized_payload ->> 'amount')::numeric)::text AS amount FROM monetization_events e WHERE e.workspace_id = $1 AND e.status = 'normalized' AND e.received_at >= $2 AND e.received_at <= $3 AND (e.normalized_payload ->> 'amount') ~ '^-?[0-9]+(\\.[0-9]+)?$'${assetEventClause} GROUP BY 1 ORDER BY 1`, params);
      const attributionRows = await m.query(`SELECT a.status::text AS status, count(*)::int AS count FROM monetization_attributions a JOIN monetization_events e ON e.workspace_id = a.workspace_id AND e.id = a.event_id WHERE a.workspace_id = $1 AND e.received_at >= $2 AND e.received_at <= $3${assetAttributionClause} GROUP BY a.status`, params);
      const attributionRevenueRows = await m.query(`SELECT a.currency, SUM(a.amount)::text AS amount FROM monetization_attributions a JOIN monetization_events e ON e.workspace_id = a.workspace_id AND e.id = a.event_id WHERE a.workspace_id = $1 AND e.received_at >= $2 AND e.received_at <= $3${assetAttributionClause} GROUP BY a.currency ORDER BY a.currency`, params);
      const missingRows = await m.query(`SELECT count(*)::int AS count FROM monetization_events e WHERE e.workspace_id = $1 AND e.status = 'normalized' AND e.received_at >= $2 AND e.received_at <= $3${assetEventClause} AND NOT EXISTS (SELECT 1 FROM monetization_attributions a WHERE a.workspace_id = e.workspace_id AND a.event_id = e.id)`, params);
      const syncRows = await m.query(`SELECT COALESCE(s.status::text, 'unknown') AS status, count(*)::int AS count FROM monetization_sync_runs s WHERE s.workspace_id = $1 AND s.created_at >= $2 AND s.created_at <= $3 GROUP BY 1`, syncParams);
      const eventStatusCounts: Record<string, number> = Object.fromEntries(Object.values(MonetizationEventStatus).map((status) => [status, 0]));
      for (const row of eventRows as Array<{ status: string; count: number }>) eventStatusCounts[row.status] = Number(row.count);
      const attributionStatusCounts: Record<string, number> = Object.fromEntries(Object.values(MonetizationAttributionStatus).map((status) => [status, 0]));
      for (const row of attributionRows as Array<{ status: string; count: number }>) attributionStatusCounts[row.status] = Number(row.count);
      return {
        window: { start: windowStart.toISOString(), end: windowEnd.toISOString() },
        events: { byStatus: eventStatusCounts, missingAttribution: Number((missingRows[0] as { count: number } | undefined)?.count ?? 0), revenueByCurrency: eventRevenueRows },
        attributions: { byStatus: attributionStatusCounts, amountByCurrency: attributionRevenueRows },
        syncRuns: { byStatus: syncRows },
      };
    });
  }

  requestReconciliation(workspaceId: string, dto: ReconciliationWindowDto, actorId?: string) {
    const { assetId, windowStart, windowEnd } = this.normalizeReconciliationWindow(dto);
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      const aggregateId = assetId ?? workspaceId;
      const payload = { workspaceId, assetId: assetId ?? null, windowStart: windowStart.toISOString(), windowEnd: windowEnd.toISOString() };
      const outboxRepo = m.getRepository(OutboxEvent);
      const existing = await outboxRepo.findOne({ where: { workspaceId, eventType: 'monetization.reconciliation_requested', aggregateId } as any, order: { createdAt: 'DESC' } });
      const existingPayload = (existing?.payload ?? {}) as Record<string, unknown>;
      if (existing && existingPayload.workspaceId === payload.workspaceId && existingPayload.assetId === payload.assetId && existingPayload.windowStart === payload.windowStart && existingPayload.windowEnd === payload.windowEnd) return { deduped: true, eventId: existing.id, payload };
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.reconciliation_requested', resourceType: 'monetization_reconciliation', resourceId: aggregateId, metadata: payload as any });
      const outbox = await outboxRepo.insert({ workspaceId, eventType: 'monetization.reconciliation_requested', aggregateType: 'monetization_reconciliation', aggregateId, payload } as any);
      return { deduped: false, eventId: outbox.identifiers[0]?.id as string | undefined, payload };
    });
  }

  private normalizeReconciliationWindow(dto: ReconciliationWindowDto) {
    const windowEnd = dto.windowEnd ? new Date(dto.windowEnd) : new Date();
    const windowStart = dto.windowStart ? new Date(dto.windowStart) : new Date(windowEnd.getTime() - 24 * 60 * 60 * 1000);
    if (!Number.isFinite(windowStart.getTime()) || !Number.isFinite(windowEnd.getTime()) || windowStart.getTime() > windowEnd.getTime()) throw new BadRequestException('Invalid reconciliation window');
    return { assetId: dto.assetId, windowStart, windowEnd };
  }

  async ingestWebhook(workspaceId: string, providerKey: string, dto: IngestMonetizationWebhookDto, signature: string | undefined, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (!dto.providerAccountId) throw new BadRequestException('providerAccountId is required for webhook ingestion');
      const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: dto.providerAccountId, workspaceId, deletedAt: IsNull() } as any });
      if (!account) throw new NotFoundException('Provider account not found');
      if (account.providerKey !== providerKey) throw new BadRequestException('providerAccountId does not match providerKey');
      const signatureValid = this.verifyWebhookSignature(providerKey, account.secretRef, dto, signature);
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

  private verifyWebhookSignature(providerKey: string, secretRef: string | null, dto: IngestMonetizationWebhookDto, signature: string | undefined): boolean | null {
    return getMonetizationProvider(providerKey).verifyWebhookSignature({ secretRef, dto, signature });
  }

  async ingestEvent(workspaceId: string, dto: IngestMonetizationEventDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, (m) => this.ingestEventWithManager(m, workspaceId, dto, actorId));
  }

  async reprocessEvent(workspaceId: string, eventId: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(MonetizationEvent);
      const event = await repo.findOne({ where: { id: eventId, workspaceId } as any });
      if (!event) throw new NotFoundException('Monetization event not found');
      const normalized = this.normalizeEvent({
        providerKey: event.providerKey,
        providerEventId: event.providerEventId,
        eventType: event.eventType,
        providerAccountId: event.providerAccountId ?? undefined,
        signatureValid: event.signatureValid ?? undefined,
        receivedAt: event.receivedAt?.toISOString(),
        payload: (event.rawPayload ?? {}) as Record<string, unknown>,
      });
      event.normalizedPayload = normalized.payload;
      event.errorMessage = normalized.error ?? null;
      event.status = normalized.error ? MonetizationEventStatus.FAILED : MonetizationEventStatus.NORMALIZED;
      event.processedAt = null;
      const saved = await repo.save(event);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.event_reprocessed', resourceType: 'monetization_event', resourceId: saved.id, metadata: { providerKey: saved.providerKey, status: saved.status } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.event_reprocessed', aggregateType: 'monetization_event', aggregateId: saved.id, payload: { workspaceId, eventId: saved.id, providerKey: saved.providerKey, providerEventId: saved.providerEventId, status: saved.status } } as any);
      return saved;
    });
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
        processedAt: null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.event_ingested', resourceType: 'monetization_event', resourceId: row.id, metadata: { providerKey: row.providerKey, eventType: row.eventType, status: row.status, deduped: false } as any });
      await m.getRepository(OutboxEvent).insert({ workspaceId, eventType: 'monetization.event_ingested', aggregateType: 'monetization_event', aggregateId: row.id, payload: { workspaceId, eventId: row.id, providerKey: row.providerKey, providerEventId: row.providerEventId, eventType: row.eventType, status: row.status } } as any);
      return { deduped: false, event: row };
  }

  private normalizeEvent(dto: IngestMonetizationEventDto): { payload: Record<string, unknown>; error?: string } {
    return getMonetizationProvider(dto.providerKey).normalizeEvent(dto);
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
