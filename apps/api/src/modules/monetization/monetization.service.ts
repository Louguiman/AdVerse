import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { MONETIZATION_SECRET_REF_PATTERN, canonicalMonetizationScoringHash, computeMonetizationAssessment, validateMonetizationScoringConfig, AffiliateAccount, AffiliateCampaign, AffiliateClick, AffiliateCommission, AffiliateConversion, AffiliateLink, AffiliatePayout, AffiliateProgram, AffiliateSettlementStatus, Asset, AuditLog, MonetizationAssessment, MonetizationAssessmentStatus, MonetizationAttribution, MonetizationAttributionStatus, MonetizationChannel, MonetizationChannelConfiguration, MonetizationChannelKind, MonetizationChannelStatus, MonetizationEvent, MonetizationEventStatus, MonetizationPlacement, MonetizationPlacementPolicyStatus, MonetizationPolicyDecision, MonetizationPolicyDecisionStatus, MonetizationProfile, MonetizationProvider, MonetizationProviderAccount, MonetizationScoringConfig, MonetizationSyncRun, MonetizationSyncRunStatus, OutboxEvent, withWorkspaceContext } from '@adverse/database';
import { CreateAssessmentDto } from './dto/create-assessment.dto';
import { CreateMonetizationChannelDto } from './dto/create-monetization-channel.dto';
import { CreateMonetizationProfileDto } from './dto/create-monetization-profile.dto';
import { CreateMonetizationProviderDto } from './dto/create-monetization-provider.dto';
import { CreateMonetizationScoringConfigDto } from './dto/create-monetization-scoring-config.dto';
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
import { CreateAffiliateProgramDto } from './dto/create-affiliate-program.dto';
import { CreateAffiliateAccountDto } from './dto/create-affiliate-account.dto';
import { CreateAffiliateCampaignDto } from './dto/create-affiliate-campaign.dto';
import { CreateAffiliateLinkDto } from './dto/create-affiliate-link.dto';
import { IngestAffiliateConversionDto } from './dto/ingest-affiliate-conversion.dto';
import { IngestAffiliatePayoutDto } from './dto/ingest-affiliate-payout.dto';
import { IngestAffiliateWebhookDto } from './dto/ingest-affiliate-webhook.dto';
import { UpdateAffiliateSettlementDto } from './dto/update-affiliate-settlement.dto';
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
      const scoring = await this.resolveScoringConfig(m, workspaceId, dto.scoringVersion);
      const row = await m.getRepository(MonetizationProfile).save({
        workspaceId, assetId: dto.assetId ?? null, key: dto.key, name: dto.name,
        status: dto.status ?? MonetizationChannelStatus.DRAFT,
        scoringVersion: scoring?.version ?? dto.scoringVersion ?? 'v1',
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
        if (assessment.scoringConfigId) {
          const config = await m.getRepository(MonetizationScoringConfig).findOne({ where: { id: assessment.scoringConfigId, workspaceId } as any });
          if (!config || !config.isActive) throw new BadRequestException('Assessment scoring version is not active');
        }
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
      if (dto.secretRef && !MONETIZATION_SECRET_REF_PATTERN.test(dto.secretRef)) {
        throw new BadRequestException('secretRef must use env:, vault:, or secret: reference format');
      }
      const provider = await m.getRepository(MonetizationProvider).findOne({ where: { workspaceId, providerKey: dto.providerKey } as any });
      if (provider && provider.status !== 'active') throw new BadRequestException('Monetization provider is disabled');
      const row = await m.getRepository(MonetizationProviderAccount).save({
        workspaceId, providerKey: dto.providerKey, name: dto.name, status: dto.status ?? undefined,
        providerId: provider?.id ?? null,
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
      const profile = dto.profileId
        ? await m.getRepository(MonetizationProfile).findOne({ where: { id: dto.profileId, workspaceId, deletedAt: IsNull() } as any })
        : null;
      const scoring = dto.inputs
        ? await this.resolveScoringConfig(m, workspaceId, dto.scoringVersion ?? profile?.scoringVersion)
        : await this.resolveScoringConfig(m, workspaceId, dto.scoringVersion);
      const computed = dto.inputs
        ? (() => {
            if (!scoring) throw new BadRequestException('No active monetization scoring config for inputs');
            try {
              return computeMonetizationAssessment(scoring.weights, scoring.thresholds, dto.inputs!);
            } catch (err) {
              throw new BadRequestException(err instanceof Error ? err.message : 'Invalid scoring inputs');
            }
          })()
        : null;
      const recommendation = dto.recommendation ?? computed?.recommendation ?? this.defaultRecommendation(asset, dto);
      const score = computed?.score ?? (dto.score == null ? null : dto.score.toFixed(4));
      const row = await m.getRepository(MonetizationAssessment).save({
        workspaceId, assetId: dto.assetId ?? null, profileId: dto.profileId ?? null,
        status: dto.status ?? MonetizationAssessmentStatus.DRAFT,
        scoringVersion: scoring?.version ?? dto.scoringVersion ?? 'v1',
        scoringConfigId: scoring?.id ?? null,
        score, recommendation, rationale: dto.rationale ?? computed?.rationale ?? {},
        metadata: { ...(dto.metadata ?? {}), recommendationOnly: true }, createdBy: actorId ?? null,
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

  listProviders(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(MonetizationProvider).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' } }));
  }

  async createProvider(workspaceId: string, dto: CreateMonetizationProviderDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`monetization-provider:${workspaceId}:${dto.providerKey}`]);
      const repo = m.getRepository(MonetizationProvider);
      const existing = await repo.findOne({ where: { workspaceId, providerKey: dto.providerKey } as any });
      if (existing) throw new ConflictException('Monetization provider already exists');
      const row = await repo.save({
        workspaceId, providerKey: dto.providerKey, name: dto.name,
        capabilities: dto.capabilities ?? [], configSchema: dto.configSchema ?? {},
        status: dto.status ?? 'active', metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.provider_created', resourceType: 'monetization_provider', resourceId: row.id, metadata: { providerKey: row.providerKey, status: row.status } as any });
      return row;
    });
  }

  listScoringConfigs(workspaceId: string, key?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(MonetizationScoringConfig).find({ where: { workspaceId, ...(key ? { key } : {}) } as any, order: { createdAt: 'DESC' } }));
  }

  async createScoringConfig(workspaceId: string, dto: CreateMonetizationScoringConfigDto, actorId?: string) {
    try {
      validateMonetizationScoringConfig(dto.weights, dto.thresholds ?? {});
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'Invalid scoring config');
    }
    const key = dto.key ?? 'default';
    const configHash = canonicalMonetizationScoringHash(dto.weights as Record<string, number>, (dto.thresholds ?? {}) as Record<string, number>);
    const row = await withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`monetization-scoring:${workspaceId}:${key}:${dto.version}`]);
      const repo = m.getRepository(MonetizationScoringConfig);
      const existing = await repo.findOne({ where: { workspaceId, key, version: dto.version } as any });
      if (existing) throw new ConflictException('Scoring config version already exists');
      const saved = await repo.save({
        workspaceId, key, version: dto.version, weights: dto.weights as Record<string, number>,
        thresholds: (dto.thresholds ?? {}) as Record<string, number>,
        configHash, isActive: false, metadata: dto.metadata ?? {}, createdBy: actorId ?? null,
      });
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.scoring_config_created', resourceType: 'monetization_scoring_config', resourceId: saved.id, metadata: { key, version: dto.version, configHash } as any });
      return saved;
    });
    if (dto.isActive) return this.activateScoringConfig(workspaceId, row.id, actorId);
    return row;
  }

  async activateScoringConfig(workspaceId: string, id: string, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const repo = m.getRepository(MonetizationScoringConfig);
      const row = await repo.findOne({ where: { id, workspaceId } as any });
      if (!row) throw new NotFoundException('Monetization scoring config not found');
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`monetization-scoring-active:${workspaceId}:${row.key}`]);
      if (row.isActive) return row;
      await repo.update({ workspaceId, key: row.key, isActive: true } as any, { isActive: false } as any);
      await repo.update({ id: row.id, workspaceId } as any, { isActive: true } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.scoring_config_activated', resourceType: 'monetization_scoring_config', resourceId: row.id, metadata: { key: row.key, version: row.version } as any });
      return repo.findOne({ where: { id, workspaceId } as any });
    });
  }

  private async resolveScoringConfig(manager: any, workspaceId: string, version?: string | null) {
    const repo = manager.getRepository(MonetizationScoringConfig);
    if (version) {
      const byVersion = await repo.find({ where: { workspaceId, version } as any, order: { createdAt: 'DESC' } });
      return byVersion.find((r: MonetizationScoringConfig) => r.key === 'default') ?? byVersion[0] ?? null;
    }
    const active = await repo.find({ where: { workspaceId, isActive: true } as any, order: { createdAt: 'DESC' } });
    return active.find((r: MonetizationScoringConfig) => r.key === 'default') ?? active[0] ?? null;
  }

  private normalizeCurrency(value?: string) {
    return (value ?? 'XXX').trim().toUpperCase().slice(0, 3) || 'XXX';
  }

  private record(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  }

  private stringValue(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null;
  }

  private parseDate(value: string | undefined, fallback?: Date) {
    const date = value ? new Date(value) : fallback ?? new Date();
    if (!Number.isFinite(date.getTime())) throw new BadRequestException('Invalid affiliate date');
    return date;
  }

  private async decimalProduct(manager: any, amount: string, rate: string) {
    const rows = await manager.query('SELECT ($1::numeric * $2::numeric)::text AS value', [amount, rate]);
    return String(rows?.[0]?.value ?? '0');
  }

  private async emitOutbox(manager: any, workspaceId: string, eventType: string, aggregateType: string, aggregateId: string, payload: Record<string, unknown>) {
    return manager.getRepository(OutboxEvent).save({ workspaceId, eventType, aggregateType, aggregateId, payload } as any);
  }

  private async requireAffiliateProgram(manager: any, workspaceId: string, programId: string) {
    const program = await manager.getRepository(AffiliateProgram).findOne({ where: { id: programId, workspaceId, deletedAt: IsNull() } as any });
    if (!program) throw new NotFoundException('Affiliate program not found');
    return program;
  }

  private async requireAffiliateAccount(manager: any, workspaceId: string, accountId: string) {
    const account = await manager.getRepository(AffiliateAccount).findOne({ where: { id: accountId, workspaceId, deletedAt: IsNull() } as any });
    if (!account) throw new NotFoundException('Affiliate account not found');
    return account;
  }

  private async requireAffiliateCampaign(manager: any, workspaceId: string, campaignId: string) {
    const campaign = await manager.getRepository(AffiliateCampaign).findOne({ where: { id: campaignId, workspaceId, deletedAt: IsNull() } as any });
    if (!campaign) throw new NotFoundException('Affiliate campaign not found');
    return campaign;
  }

  private assertCommissionTransition(from: AffiliateSettlementStatus, to: AffiliateSettlementStatus) {
    if (from === to) return;
    const allowed: Record<string, AffiliateSettlementStatus[]> = {
      [AffiliateSettlementStatus.PENDING]: [AffiliateSettlementStatus.APPROVED, AffiliateSettlementStatus.REVERSED],
      [AffiliateSettlementStatus.APPROVED]: [AffiliateSettlementStatus.PAID, AffiliateSettlementStatus.REVERSED],
      [AffiliateSettlementStatus.REVERSED]: [AffiliateSettlementStatus.PENDING],
      [AffiliateSettlementStatus.PAID]: [],
    };
    if (!(allowed[from] ?? []).includes(to)) throw new BadRequestException(`Invalid commission transition: ${from} -> ${to}`);
  }

  listAffiliatePrograms(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(AffiliateProgram).find({ where: { workspaceId, deletedAt: IsNull() } as any, order: { createdAt: 'DESC' } }));
  }

  createAffiliateProgram(workspaceId: string, dto: CreateAffiliateProgramDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const row = await m.getRepository(AffiliateProgram).save({
        workspaceId, providerKey: dto.providerKey, externalProgramId: dto.externalProgramId, name: dto.name,
        status: dto.status ?? MonetizationChannelStatus.DRAFT, config: dto.config ?? {}, secretRef: dto.secretRef ?? null,
        metadata: dto.metadata ?? {}, deletedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.program_created', resourceType: 'affiliate_program', resourceId: row.id, metadata: { providerKey: row.providerKey, externalProgramId: row.externalProgramId, hasSecretRef: !!row.secretRef } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.program_created', 'affiliate_program', row.id, { workspaceId, programId: row.id, providerKey: row.providerKey, status: row.status });
      return row;
    });
  }

  listAffiliateAccounts(workspaceId: string, programId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (programId) await this.requireAffiliateProgram(m, workspaceId, programId);
      return m.getRepository(AffiliateAccount).find({ where: { workspaceId, deletedAt: IsNull(), ...(programId ? { programId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createAffiliateAccount(workspaceId: string, dto: CreateAffiliateAccountDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const program = await this.requireAffiliateProgram(m, workspaceId, dto.programId);
      if (dto.providerAccountId) {
        const providerAccount = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: dto.providerAccountId, workspaceId, deletedAt: IsNull() } as any });
        if (!providerAccount) throw new NotFoundException('Provider account not found');
        if (providerAccount.providerKey !== program.providerKey) throw new BadRequestException('Provider account does not match affiliate program provider');
      }
      const row = await m.getRepository(AffiliateAccount).save({
        workspaceId, programId: program.id, providerAccountId: dto.providerAccountId ?? null, name: dto.name,
        status: dto.status ?? MonetizationChannelStatus.DRAFT, config: dto.config ?? {}, secretRef: dto.secretRef ?? null,
        metadata: dto.metadata ?? {}, deletedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.account_created', resourceType: 'affiliate_account', resourceId: row.id, metadata: { programId: row.programId, hasSecretRef: !!row.secretRef } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.account_created', 'affiliate_account', row.id, { workspaceId, accountId: row.id, programId: row.programId, status: row.status });
      return row;
    });
  }

  listAffiliateCampaigns(workspaceId: string, programId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (programId) await this.requireAffiliateProgram(m, workspaceId, programId);
      return m.getRepository(AffiliateCampaign).find({ where: { workspaceId, deletedAt: IsNull(), ...(programId ? { programId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createAffiliateCampaign(workspaceId: string, dto: CreateAffiliateCampaignDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const program = await this.requireAffiliateProgram(m, workspaceId, dto.programId);
      if (dto.accountId) {
        const account = await this.requireAffiliateAccount(m, workspaceId, dto.accountId);
        if (account.programId !== program.id) throw new BadRequestException('Affiliate account must belong to the program');
      }
      const row = await m.getRepository(AffiliateCampaign).save({
        workspaceId, programId: program.id, accountId: dto.accountId ?? null, key: dto.key, name: dto.name,
        status: dto.status ?? MonetizationChannelStatus.DRAFT, config: dto.config ?? {}, metadata: dto.metadata ?? {}, deletedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.campaign_created', resourceType: 'affiliate_campaign', resourceId: row.id, metadata: { programId: row.programId, accountId: row.accountId, key: row.key } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.campaign_created', 'affiliate_campaign', row.id, { workspaceId, campaignId: row.id, programId: row.programId, accountId: row.accountId, status: row.status });
      return row;
    });
  }

  listAffiliateLinks(workspaceId: string, assetId?: string, campaignId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (assetId) await this.requireAsset(m, workspaceId, assetId);
      if (campaignId) await this.requireAffiliateCampaign(m, workspaceId, campaignId);
      return m.getRepository(AffiliateLink).find({ where: { workspaceId, deletedAt: IsNull(), ...(assetId ? { assetId } : {}), ...(campaignId ? { campaignId } : {}) } as any, order: { createdAt: 'DESC' } });
    });
  }

  createAffiliateLink(workspaceId: string, dto: CreateAffiliateLinkDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const campaign = await this.requireAffiliateCampaign(m, workspaceId, dto.campaignId);
      if (dto.assetId) await this.requireAsset(m, workspaceId, dto.assetId);
      const metadata = { ...(dto.metadata ?? {}), ...(dto.commissionRate ? { commissionRate: dto.commissionRate } : {}) };
      const row = await m.getRepository(AffiliateLink).save({
        workspaceId, campaignId: campaign.id, assetId: dto.assetId ?? null, key: dto.key, token: dto.token,
        destinationUrl: dto.destinationUrl, disclosureText: dto.disclosureText ?? 'Advertising disclosure: some links on this site are affiliate links.',
        requiresDisclosure: dto.requiresDisclosure ?? true, rel: dto.rel ?? 'nofollow sponsored',
        status: dto.status ?? MonetizationChannelStatus.DRAFT, metadata, deletedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.link_created', resourceType: 'affiliate_link', resourceId: row.id, metadata: { campaignId: row.campaignId, assetId: row.assetId, token: row.token, status: row.status } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.link_created', 'affiliate_link', row.id, { workspaceId, linkId: row.id, campaignId: row.campaignId, assetId: row.assetId, token: row.token, status: row.status });
      return row;
    });
  }

  ingestAffiliateConversion(workspaceId: string, dto: IngestAffiliateConversionDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const link = await m.getRepository(AffiliateLink).findOne({ where: { workspaceId, token: dto.linkToken, deletedAt: IsNull() } as any });
      if (!link) throw new NotFoundException('Affiliate link not found');
      if (dto.clickId) {
        const click = await m.getRepository(AffiliateClick).findOne({ where: { id: dto.clickId, workspaceId, linkId: link.id } as any });
        if (!click) throw new NotFoundException('Affiliate click not found');
      }
      const conversionRepo = m.getRepository(AffiliateConversion);
      const existing = await conversionRepo.findOne({ where: { workspaceId, providerKey: dto.providerKey, providerTxId: dto.providerTxId } as any });
      if (existing) {
        const commission = await m.getRepository(AffiliateCommission).findOne({ where: { workspaceId, conversionId: existing.id } as any });
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.conversion_deduped', resourceType: 'affiliate_conversion', resourceId: existing.id, metadata: { providerKey: dto.providerKey, providerTxId: dto.providerTxId } as any });
        return { deduped: true, conversion: existing, commission };
      }
      const currency = this.normalizeCurrency(dto.currency);
      const occurredAt = this.parseDate(dto.occurredAt);
      const rate = dto.commissionRate ?? this.stringValue((link.metadata ?? {}).commissionRate) ?? '0';
      const commissionAmount = dto.commissionAmount ?? await this.decimalProduct(m, dto.amount, rate);
      const conversion = await conversionRepo.save({
        workspaceId, linkId: link.id, clickId: dto.clickId ?? null, providerKey: dto.providerKey, providerTxId: dto.providerTxId,
        amount: dto.amount, currency, status: AffiliateSettlementStatus.PENDING, occurredAt,
        rawPayload: dto.payload ?? {}, normalizedPayload: { amount: dto.amount, currency, linkToken: dto.linkToken, clickId: dto.clickId ?? null, providerTxId: dto.providerTxId },
        metadata: dto.metadata ?? {}, processedAt: null,
      } as any);
      const commission = await m.getRepository(AffiliateCommission).save({
        workspaceId, conversionId: conversion.id, amount: commissionAmount, currency, rate,
        status: AffiliateSettlementStatus.PENDING, approvedAt: null, reversedAt: null, paidAt: null,
        metadata: { source: 'conversion', providerTxId: dto.providerTxId, linkToken: dto.linkToken },
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.conversion_received', resourceType: 'affiliate_conversion', resourceId: conversion.id, metadata: { providerKey: dto.providerKey, providerTxId: dto.providerTxId, linkId: link.id, amount: dto.amount, currency } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.conversion_received', 'affiliate_conversion', conversion.id, { workspaceId, conversionId: conversion.id, commissionId: commission.id, linkId: link.id, providerKey: dto.providerKey, providerTxId: dto.providerTxId, amount: dto.amount, currency });
      return { deduped: false, conversion, commission };
    });
  }

  listAffiliateConversions(workspaceId: string, linkId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (linkId) {
        const link = await m.getRepository(AffiliateLink).findOne({ where: { id: linkId, workspaceId, deletedAt: IsNull() } as any });
        if (!link) throw new NotFoundException('Affiliate link not found');
      }
      return m.getRepository(AffiliateConversion).find({ where: { workspaceId, ...(linkId ? { linkId } : {}) } as any, order: { occurredAt: 'DESC' }, take: 200 });
    });
  }

  listAffiliateCommissions(workspaceId: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, (m) => m.getRepository(AffiliateCommission).find({ where: { workspaceId } as any, order: { createdAt: 'DESC' }, take: 200 }));
  }

  requestAffiliateCommissionStatus(workspaceId: string, commissionId: string, dto: UpdateAffiliateSettlementDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const commission = await m.getRepository(AffiliateCommission).findOne({ where: { id: commissionId, workspaceId } as any });
      if (!commission) throw new NotFoundException('Affiliate commission not found');
      this.assertCommissionTransition(commission.status, dto.status);
      if (commission.status === dto.status) return { deduped: true, eventId: null, commission };
      const outboxRepo = m.getRepository(OutboxEvent);
      const existing = await outboxRepo.findOne({ where: { workspaceId, eventType: 'monetization.affiliate.commission_status_requested', aggregateId: commission.id } as any, order: { createdAt: 'DESC' } });
      const existingPayload = this.record(existing?.payload);
      if (existing && existingPayload.status === dto.status) return { deduped: true, eventId: existing.id, commission };
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.commission_status_requested', resourceType: 'affiliate_commission', resourceId: commission.id, metadata: { from: commission.status, to: dto.status, reason: dto.reason ?? null } as any });
      const outbox = await this.emitOutbox(m, workspaceId, 'monetization.affiliate.commission_status_requested', 'affiliate_commission', commission.id, { workspaceId, commissionId: commission.id, status: dto.status, reason: dto.reason ?? null });
      return { deduped: false, eventId: outbox.id, commission };
    });
  }

  ingestAffiliatePayout(workspaceId: string, dto: IngestAffiliatePayoutDto, actorId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      const account = await this.requireAffiliateAccount(m, workspaceId, dto.accountId);
      const program = await this.requireAffiliateProgram(m, workspaceId, account.programId);
      if (program.providerKey !== dto.providerKey) throw new BadRequestException('providerKey does not match affiliate program provider');
      const periodStart = this.parseDate(dto.periodStart);
      const periodEnd = this.parseDate(dto.periodEnd);
      if (periodStart.getTime() > periodEnd.getTime()) throw new BadRequestException('Invalid payout period');
      const repo = m.getRepository(AffiliatePayout);
      const existing = await repo.findOne({ where: { workspaceId, providerKey: dto.providerKey, providerTxId: dto.providerTxId } as any });
      if (existing) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.payout_deduped', resourceType: 'affiliate_payout', resourceId: existing.id, metadata: { providerKey: dto.providerKey, providerTxId: dto.providerTxId } as any });
        return { deduped: true, payout: existing };
      }
      const currency = this.normalizeCurrency(dto.currency);
      const payout = await repo.save({
        workspaceId, accountId: account.id, providerKey: dto.providerKey, providerTxId: dto.providerTxId,
        amount: dto.amount, currency, status: AffiliateSettlementStatus.PENDING, periodStart, periodEnd,
        metadata: { ...(dto.metadata ?? {}), ...(dto.payload ? { receivedPayload: dto.payload } : {}) }, processedAt: null,
      } as any);
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.payout_reported', resourceType: 'affiliate_payout', resourceId: payout.id, metadata: { accountId: account.id, providerKey: dto.providerKey, providerTxId: dto.providerTxId, amount: dto.amount, currency } as any });
      await this.emitOutbox(m, workspaceId, 'monetization.affiliate.payout_reported', 'affiliate_payout', payout.id, { workspaceId, payoutId: payout.id, accountId: account.id, providerKey: dto.providerKey, providerTxId: dto.providerTxId, amount: dto.amount, currency });
      return { deduped: false, payout };
    });
  }

  listAffiliatePayouts(workspaceId: string, accountId?: string) {
    return withWorkspaceContext(this.dataSource, { workspaceId }, async (m) => {
      if (accountId) await this.requireAffiliateAccount(m, workspaceId, accountId);
      return m.getRepository(AffiliatePayout).find({ where: { workspaceId, ...(accountId ? { accountId } : {}) } as any, order: { periodEnd: 'DESC' }, take: 200 });
    });
  }

  async ingestAffiliateWebhook(workspaceId: string, providerKey: string, dto: IngestAffiliateWebhookDto, signature: string | undefined, actorId?: string) {
    await withWorkspaceContext(this.dataSource, { workspaceId, userId: actorId }, async (m) => {
      if (!dto.providerAccountId) throw new BadRequestException('providerAccountId is required for webhook ingestion');
      const account = await m.getRepository(MonetizationProviderAccount).findOne({ where: { id: dto.providerAccountId, workspaceId, deletedAt: IsNull() } as any });
      if (!account) throw new NotFoundException('Provider account not found');
      if (account.providerKey !== providerKey) throw new BadRequestException('providerAccountId does not match providerKey');
      const signatureValid = this.verifyWebhookSignature(providerKey, account.secretRef, dto, signature);
      if (signatureValid === false) {
        await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.webhook_signature_invalid', resourceType: 'monetization_provider_account', resourceId: account.id, metadata: { providerKey, providerEventId: dto.providerEventId } as any });
        throw new BadRequestException('Invalid webhook signature');
      }
      await m.getRepository(AuditLog).insert({ workspaceId, actorId: actorId ?? null, action: 'monetization.affiliate.webhook_accepted', resourceType: 'monetization_provider_account', resourceId: account.id, metadata: { providerKey, providerEventId: dto.providerEventId, eventType: dto.eventType, signatureValid: signatureValid ?? null } as any });
    });
    const payload = this.record(dto.payload);
    const linkToken = this.stringValue(payload.linkToken);
    const accountId = this.stringValue(payload.accountId);
    const conversionIntent = dto.eventType.includes('conversion') || !!linkToken;
    const payoutIntent = dto.eventType.includes('payout') || !!accountId;
    if (conversionIntent && payoutIntent) throw new BadRequestException('Ambiguous affiliate webhook payload');
    if (conversionIntent) {
      if (!linkToken) throw new BadRequestException('linkToken is required for affiliate conversion webhooks');
      const result = await this.ingestAffiliateConversion(workspaceId, {
        providerKey, providerTxId: this.stringValue(payload.providerTxId) ?? dto.providerEventId,
        linkToken, amount: this.stringValue(payload.amount) ?? this.stringValue(payload.commissionAmount) ?? '0',
        currency: this.stringValue(payload.currency) ?? undefined,
        occurredAt: this.stringValue(payload.occurredAt) ?? undefined,
        commissionRate: this.stringValue(payload.commissionRate) ?? undefined,
        commissionAmount: this.stringValue(payload.commissionAmount) ?? undefined,
        payload, metadata: { webhookProviderEventId: dto.providerEventId, webhookEventType: dto.eventType },
      }, actorId);
      return { kind: 'conversion', ...result };
    }
    if (payoutIntent) {
      if (!accountId) throw new BadRequestException('accountId is required for affiliate payout webhooks');
      const result = await this.ingestAffiliatePayout(workspaceId, {
        accountId, providerKey, providerTxId: this.stringValue(payload.providerTxId) ?? dto.providerEventId,
        amount: this.stringValue(payload.amount) ?? '0', currency: this.stringValue(payload.currency) ?? undefined,
        periodStart: this.stringValue(payload.periodStart) ?? new Date().toISOString(),
        periodEnd: this.stringValue(payload.periodEnd) ?? new Date().toISOString(),
        payload, metadata: { webhookProviderEventId: dto.providerEventId, webhookEventType: dto.eventType },
      }, actorId);
      return { kind: 'payout', ...result };
    }
    throw new BadRequestException('Unsupported affiliate webhook payload');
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
